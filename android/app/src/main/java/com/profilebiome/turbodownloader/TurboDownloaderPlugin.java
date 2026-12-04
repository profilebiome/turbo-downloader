package com.profilebiome.turbodownloader;

import android.app.DownloadManager;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Puente con el gestor de descargas del sistema Android: descargas reales a la carpeta
 * Downloads del móvil, con notificaciones y pausa/reanudación nativas.
 */
@CapacitorPlugin(name = "TurboDownloader")
public class TurboDownloaderPlugin extends Plugin {

    private DownloadManager manager() {
        return (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
    }

    @PluginMethod
    public void enqueue(PluginCall call) {
        String url = call.getString("url");
        String name = call.getString("name", "descarga.bin");
        if (url == null || url.isEmpty()) {
            call.reject("URL requerida");
            return;
        }
        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setTitle(name);
            request.setDescription("TURBO DOWNLOADER");
            request.setNotificationVisibility(
                DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
            );
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(true);
            long id = manager().enqueue(request);
            JSObject ret = new JSObject();
            ret.put("id", String.valueOf(id));
            call.resolve(ret);
        } catch (Exception error) {
            call.reject(error.getMessage());
        }
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSArray ids = call.getArray("ids");
        JSArray items = new JSArray();
        try {
            if (ids != null) {
                for (int i = 0; i < ids.length(); i++) {
                    long id = Long.parseLong(ids.getString(i));
                    Cursor cursor = manager().query(new DownloadManager.Query().setFilterById(id));
                    if (cursor != null && cursor.moveToFirst()) {
                        JSObject item = new JSObject();
                        item.put("id", String.valueOf(id));
                        item.put(
                            "status",
                            cursor.getInt(
                                cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)
                            )
                        );
                        item.put(
                            "received",
                            cursor.getLong(
                                cursor.getColumnIndexOrThrow(
                                    DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR
                                )
                            )
                        );
                        item.put(
                            "size",
                            cursor.getLong(
                                cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)
                            )
                        );
                        item.put(
                            "reason",
                            cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON))
                        );
                        items.put(item);
                        cursor.close();
                    }
                }
            }
        } catch (Exception error) {
            call.reject(error.getMessage());
            return;
        }
        JSObject ret = new JSObject();
        ret.put("items", items);
        call.resolve(ret);
    }

    @PluginMethod
    public void action(PluginCall call) {
        String action = call.getString("action");
        String idValue = call.getString("id");
        if (action == null || idValue == null) {
            call.reject("action e id requeridos");
            return;
        }
        try {
            long id = Long.parseLong(idValue);
            if ("pause".equals(action)) {
                manager().pauseDownload(id);
            } else if ("resume".equals(action)) {
                manager().resumeDownload(id);
            } else if ("remove".equals(action)) {
                manager().remove(id);
            }
            call.resolve();
        } catch (Exception error) {
            call.reject(error.getMessage());
        }
    }
}
