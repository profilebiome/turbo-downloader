package com.profilebiome.turbodownloader;

import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Motor de descargas de Android: HTTP por rangos en paralelo, escritura directa a disco
 * y pausa/reanudación reales. También instala las actualizaciones de la propia app.
 */
@CapacitorPlugin(name = "TurboDownloader")
public class TurboDownloaderPlugin extends Plugin {

    private static final int COMPLETED = 3;
    private static final int ERROR = 4;

    private static final class Segment {
        long start;
        long end;
        long received;
    }

    private static final class Task {
        String id;
        String url;
        String name;
        File file;
        long size;
        String status = "queued";
        String error;
        Segment[] segments;
        int connections = 4;
        final List<HttpURLConnection> connectionsOpen = new ArrayList<>();
        volatile boolean pauseRequested;
        volatile boolean removed;
    }

    private static final Map<String, Task> TASKS = new ConcurrentHashMap<>();
    private final ExecutorService pool = Executors.newFixedThreadPool(8);

    private File downloadDir() {
        File dir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) dir = new File(getContext().getFilesDir(), "downloads");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    @PluginMethod
    public void enqueue(PluginCall call) {
        String url = call.getString("url");
        String name = call.getString("name", "descarga.bin");
        if (url == null || url.isEmpty()) {
            call.reject("URL requerida");
            return;
        }
        Task task = new Task();
        task.id = UUID.randomUUID().toString();
        task.url = url;
        task.name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
        task.file = new File(downloadDir(), task.name);
        TASKS.put(task.id, task);

        JSObject ret = new JSObject();
        ret.put("id", task.id);
        ret.put("name", task.name);
        call.resolve(ret);
        start(task);
    }

    private void start(final Task task) {
        task.status = "downloading";
        task.error = null;
        task.pauseRequested = false;
        pool.execute(() -> runTask(task));
    }

    private void runTask(Task task) {
        try {
            if (task.segments == null) {
                long size = probeSize(task.url);
                task.size = size;
                task.segments = split(size, task.connections, task.file);
            }
            List<Thread> workers = new ArrayList<>();
            for (Segment segment : task.segments) {
                if (isComplete(segment)) continue;
                Thread worker = new Thread(() -> fetchSegment(task, segment));
                workers.add(worker);
                worker.start();
            }
            for (Thread worker : workers) worker.join();

            if (task.removed) {
                task.file.delete();
                return;
            }
            if (task.pauseRequested) {
                task.status = "paused";
                return;
            }
            boolean done = true;
            for (Segment segment : task.segments) {
                if (!isComplete(segment)) done = false;
            }
            if (!done) {
                task.status = "paused";
                return;
            }
            if (task.size <= 0) {
                task.size = totalReceived(task.segments);
            }
            task.status = "completed";
            publishToDownloads(task);
        } catch (Exception error) {
            if (task.pauseRequested) {
                task.status = "paused";
            } else if (!task.removed) {
                task.status = "error";
                task.error = error.getMessage() == null ? "Error de red" : error.getMessage();
            }
        }
    }

    private static long totalReceived(Segment[] segments) {
        long total = 0;
        for (Segment segment : segments) total += segment.received;
        return total;
    }

    private static boolean isComplete(Segment segment) {
        return segment.end >= 0 && segment.received >= segment.end - segment.start + 1;
    }

    private long probeSize(String url) {
        try {
            HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setRequestMethod("HEAD");
            connection.setConnectTimeout(12000);
            connection.setReadTimeout(12000);
            connection.setRequestProperty("User-Agent", "TurboDownloader/Android");
            long size = connection.getContentLengthLong();
            connection.disconnect();
            if (size > 0) return size;
        } catch (Exception ignored) {
        }
        try {
            HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setRequestProperty("Range", "bytes=0-0");
            connection.setConnectTimeout(12000);
            connection.setReadTimeout(12000);
            connection.setRequestProperty("User-Agent", "TurboDownloader/Android");
            String range = connection.getHeaderField("Content-Range");
            connection.disconnect();
            if (range != null && range.contains("/")) {
                return Long.parseLong(range.substring(range.lastIndexOf('/') + 1));
            }
        } catch (Exception ignored) {
        }
        return 0;
    }

    private Segment[] split(long size, int count, File file) throws Exception {
        if (size <= 0) {
            Segment single = new Segment();
            single.start = 0;
            single.end = -1;
            return new Segment[] { single };
        }
        int total = Math.max(1, Math.min(count, 8));
        long chunk = size / total;
        Segment[] segments = new Segment[total];
        for (int i = 0; i < total; i++) {
            Segment segment = new Segment();
            segment.start = i * chunk;
            segment.end = i == total - 1 ? size - 1 : (i + 1) * chunk - 1;
            segments[i] = segment;
        }
        RandomAccessFile raf = new RandomAccessFile(file, "rw");
        raf.setLength(size);
        raf.close();
        return segments;
    }

    private void fetchSegment(Task task, Segment segment) {
        RandomAccessFile out = null;
        HttpURLConnection connection = null;
        try {
            long from = segment.start + segment.received;
            long to = segment.end;
            connection = (HttpURLConnection) new URL(task.url).openConnection();
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(20000);
            connection.setRequestProperty("User-Agent", "TurboDownloader/Android");
            if (to >= 0) {
                connection.setRequestProperty("Range", "bytes=" + from + "-" + to);
                connection.setRequestProperty("Accept-Encoding", "identity");
            }
            connection.connect();
            synchronized (task.connectionsOpen) {
                task.connectionsOpen.add(connection);
            }
            int code = connection.getResponseCode();
            if (code >= 400) {
                throw new IllegalStateException("El servidor respondió " + code);
            }
            if (code == 200 && to >= 0 && segment.start > 0) {
                throw new IllegalStateException("El servidor no admite rangos");
            }
            InputStream input = connection.getInputStream();
            out = new RandomAccessFile(task.file, "rw");
            out.seek(from);
            byte[] buffer = new byte[128 * 1024];
            while (true) {
                if (task.pauseRequested || task.removed) break;
                int read = input.read(buffer);
                if (read < 0) break;
                out.write(buffer, 0, read);
                synchronized (segment) {
                    segment.received += read;
                }
            }
            input.close();
        } catch (Exception error) {
            if (!task.pauseRequested && !task.removed && task.status.equals("downloading")) {
                task.status = "error";
                task.error = error.getMessage() == null ? "Error de red" : error.getMessage();
            }
        } finally {
            try {
                if (out != null) out.close();
            } catch (Exception ignored) {
            }
            if (connection != null) {
                synchronized (task.connectionsOpen) {
                    task.connectionsOpen.remove(connection);
                }
                connection.disconnect();
            }
        }
    }

    private void publishToDownloads(Task task) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return;
        try {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, task.name);
            values.put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream");
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            Uri uri = getContext().getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) return;
            try (OutputStream target = getContext().getContentResolver().openOutputStream(uri);
                 InputStream source = new FileInputStream(task.file)) {
                if (target == null) return;
                byte[] buffer = new byte[128 * 1024];
                int read;
                while ((read = source.read(buffer)) > 0) target.write(buffer, 0, read);
            }
            values.clear();
            values.put(MediaStore.Downloads.IS_PENDING, 0);
            getContext().getContentResolver().update(uri, values, null, null);
        } catch (Exception ignored) {
        }
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSArray ids = call.getArray("ids");
        JSArray items = new JSArray();
        if (ids != null) {
            for (int i = 0; i < ids.length(); i++) {
                try {
                    Task task = TASKS.get(ids.getString(i));
                    if (task == null) continue;
                    JSObject item = new JSObject();
                    item.put("id", task.id);
                    item.put("status", task.status);
                    item.put("received", task.segments == null ? 0 : totalReceived(task.segments));
                    item.put("size", task.size);
                    item.put("path", task.file.getAbsolutePath());
                    item.put("error", task.error);
                    items.put(item);
                } catch (Exception ignored) {
                }
            }
        }
        JSObject ret = new JSObject();
        ret.put("items", items);
        call.resolve(ret);
    }

    @PluginMethod
    public void action(PluginCall call) {
        String action = call.getString("action");
        String id = call.getString("id");
        Task task = id == null ? null : TASKS.get(id);
        if (action == null || task == null) {
            call.reject("Tarea no encontrada");
            return;
        }
        if ("pause".equals(action)) {
            task.pauseRequested = true;
            disconnectAll(task);
        } else if ("resume".equals(action)) {
            if (!"downloading".equals(task.status)) start(task);
        } else if ("remove".equals(action)) {
            task.removed = true;
            task.pauseRequested = true;
            disconnectAll(task);
            TASKS.remove(task.id);
            task.file.delete();
        }
        call.resolve();
    }

    private void disconnectAll(Task task) {
        synchronized (task.connectionsOpen) {
            for (HttpURLConnection connection : new ArrayList<>(task.connectionsOpen)) {
                try {
                    connection.disconnect();
                } catch (Exception ignored) {
                }
            }
            task.connectionsOpen.clear();
        }
    }

    /** Descarga una nueva versión de la app y abre el instalador de Android. */
    @PluginMethod
    public void update(final PluginCall call) {
        final String url = call.getString("url");
        if (url == null) {
            call.reject("URL requerida");
            return;
        }
        new Thread(() -> {
            try {
                File target = new File(getContext().getCacheDir(), "turbo-update.apk");
                HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setInstanceFollowRedirects(true);
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(30000);
                connection.setRequestProperty("User-Agent", "TurboDownloader/Android");
                connection.connect();
                if (connection.getResponseCode() >= 400) {
                    throw new IllegalStateException("El servidor respondió " + connection.getResponseCode());
                }
                try (InputStream input = connection.getInputStream();
                     OutputStream output = new java.io.FileOutputStream(target)) {
                    byte[] buffer = new byte[128 * 1024];
                    int read;
                    while ((read = input.read(buffer)) > 0) output.write(buffer, 0, read);
                }
                connection.disconnect();
                installFile(target);
                call.resolve();
            } catch (Exception error) {
                call.reject(error.getMessage() == null ? "No se pudo descargar la actualización" : error.getMessage());
            }
        }).start();
    }

    private void installFile(File file) {
        Uri uri = FileProvider.getUriForFile(
            getContext(),
            getContext().getPackageName() + ".fileprovider",
            file
        );
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
    }
}
