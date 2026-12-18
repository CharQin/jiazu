package cn.jiazu.family;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

/** SAF document only. No family data in the picker intent, saved activity state, or cache. */
@CapacitorPlugin(name = "LocalBackup")
public class LocalBackupPlugin extends Plugin {
    private boolean choosing;
    private Uri destination;
    private String ticket;
    private OutputStreamWriter writer;

    private void resetDocument() {
        if (writer != null) {
            try { writer.close(); } catch (IOException ignored) { /* on abort */ }
        }
        writer = null;
        destination = null;
        ticket = null;
    }

    @PluginMethod
    public synchronized void chooseFile(PluginCall call) {
        // Capacitor tracks only one activity callback per plugin.
        if (choosing) { call.reject("Picker already open"); return; }
        resetDocument();
        choosing = true;
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_LOCAL_ONLY, true);
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("filename", "家族备份.json"));
        try { startActivityForResult(call, intent, "onFileChosen"); }
        catch (RuntimeException ignored) {
            choosing = false;
            bridge.releaseCall(call);
            call.reject("Document picker unavailable");
        }
    }

    @ActivityCallback
    private synchronized void onFileChosen(PluginCall call, ActivityResult result) {
        choosing = false;
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = result.getResultCode() == Activity.RESULT_OK && data != null ? data.getData() : null;
        JSObject answer = new JSObject();
        answer.put("chosen", uri != null);
        if (uri != null) {
            if (!"content".equals(uri.getScheme())) { call.reject("Unsupported document provider"); return; }
            destination = uri;
            ticket = UUID.randomUUID().toString();
            answer.put("ticket", ticket);
        }
        call.resolve(answer);
    }

    @PluginMethod
    public synchronized void writeChunk(PluginCall call) {
        if (ticket == null || !ticket.equals(call.getString("ticket"))) { call.reject("Document selection expired"); return; }
        try {
            String text = call.getString("text");
            if (text == null) throw new IOException();
            if (writer == null) {
                OutputStream out = getContext().getContentResolver().openOutputStream(destination, "wt");
                if (out == null) throw new IOException();
                writer = new OutputStreamWriter(out, StandardCharsets.UTF_8);
            }
            writer.write(text);
            if (Boolean.TRUE.equals(call.getBoolean("final"))) {
                writer.close(); // Report provider flush/close failures before announcing success.
                writer = null;
                resetDocument();
            }
            call.resolve();
        } catch (Exception ignored) { resetDocument(); call.reject("Could not write document"); }
    }

    @PluginMethod
    public synchronized void abortWrite(PluginCall call) {
        if (ticket != null && ticket.equals(call.getString("ticket"))) resetDocument();
        call.resolve();
    }

    @Override
    protected synchronized void handleOnDestroy() { resetDocument(); super.handleOnDestroy(); }
}
