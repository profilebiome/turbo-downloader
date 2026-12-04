package com.profilebiome.turbodownloader;

import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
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
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Motor de descargas de Android: HTTP con rangos, escritura directa a disco,
 * pausa y reanudación reales. No depende de ningún servidor externo.
 */
@CapacitorPlugin(name = "TurboDownloader")
public class TurboDownloaderPlugin extends Plugin {

    private static final class Task {
        String id;
        String url;
        String name;
        File file;
        long size;
        long received;
        String status = "queued";
        String error;
        Thread worker;
        HttpURLConnection connection;
        volatile boolean pauseRequested;
        volatile boolean removed;
    }

    private static final Map<String, Task> TASKS = new ConcurrentHashMap<>();
    private final ExecutorService pool = Executors.newFixedThreadPool(3);

    private File downloadDir() {
        File dir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) {
            dir = new File(getContext().getFilesDir(), "downloads");
        }
        if (!dir.exists()) {
            dir.mkdirs();
        }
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
        task.worker = new Thread(() -> runDownload(task));
        task.worker.start();
    }

    private void runDownload(Task task) {
        RandomAccessFile out = null;
        try {
            HttpURLConnection connection = (HttpURLConnection) new URL(task.url).openConnection();
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(20000);
            connection.setRequestProperty("User-Agent", "TurboDownloader/Android");
            if (task.received > 0) {
                connection.setRequestProperty("Range", "bytes=" + task.received + "-");
            }
            task.connection = connection;
            connection.connect();

            int code = connection.getResponseCode();
            if (code >= 400) {
                throw new IllegalStateException("El servidor respondió " + code);
            }
            if (code == 200 && task.received > 0) {
                // El servidor no admite rangos: se reinicia la descarga.
                task.received = 0;
                task.file.delete();
            }

            long length = connection.getContentLengthLong();
            if (length > 0) {
                task.size = task.received + length;
            }

            out = new RandomAccessFile(task.file, task.received > 0 ? "rw" : "rw");
            out.seek(task.received);
            InputStream input = connection.getInputStream();
            byte[] buffer = new byte[128 * 1024];

            while (true) {
                if (task.pauseRequested || task.removed) {
                    break;
                }
                int read = input.read(buffer);
                if (read < 0) break;
                out.write(buffer, 0, read);
                task.received += read;
                if (task.size < task.received) task.size = task.received;
            }

            out.close();
            out = null;
            input.close();
            connection.disconnect();
            task.connection = null;

            if (task.removed) {
                task.file.delete();
            } else if (task.pauseRequested) {
                task.status = "paused";
            } else {
                task.status = "completed";
                publishToDownloads(task);
            }
        } catch (Exception error) {
            task.connection = null;
            if (task.pauseRequested) {
                task.status = "paused";
            } else if (!task.removed) {
                task.status = "error";
                task.error = error.getMessage() == null ? "Error de red" : error.getMessage();
            }
            try {
                if (out != null) out.close();
            } catch (Exception ignored) {
            }
        }
    }

    /** Copia el archivo terminado a la carpeta pública Downloads (visible para el usuario). */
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
                while ((read = source.read(buffer)) > 0) {
                    target.write(buffer, 0, read);
                }
            }
            values.clear();
            values.put(MediaStore.Downloads.IS_PENDING, 0);
            getContext().getContentResolver().update(uri, values, null, null);
        } catch (Exception ignored) {
            // Si falla, el archivo sigue disponible en la carpeta de la app.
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
                    item.put("received", task.received);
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
            try {
                if (task.connection != null) task.connection.disconnect();
            } catch (Exception ignored) {
            }
        } else if ("resume".equals(action)) {
            if (!"downloading".equals(task.status)) start(task);
        } else if ("remove".equals(action)) {
            task.removed = true;
            task.pauseRequested = true;
            try {
                if (task.connection != null) task.connection.disconnect();
            } catch (Exception ignored) {
            }
            TASKS.remove(task.id);
            task.file.delete();
        }
        call.resolve();
    }
}
