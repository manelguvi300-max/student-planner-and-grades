package app.vercel.misemestre;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.os.Messenger;
import android.os.RemoteException;
import android.os.SystemClock;
import android.provider.Settings;

/**
 * Pide el permiso de avisos desde la propia app. La abre la web (lib/android.ts), porque en algunos celulares Chrome no le
 * pasa la pregunta a la app; con el permiso dado, vuelve a la web para terminar de activarlos. O la abre Chrome (Avisos), que
 * espera la respuesta: con ella actualiza lo que tenía guardado.
 */
public class Permiso extends Activity {
    private long pedido;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (b != null) return; // ya se preguntó: falta la respuesta
        if (puede()) volver();
        else if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            pedido = SystemClock.elapsedRealtime();
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        } else ajustes();
    }

    @Override
    public void onRequestPermissionsResult(int r, String[] p, int[] dado) {
        if (puede()) volver();
        // tras dos negativas Android responde solo, sin mostrar la pregunta: queda el interruptor de los ajustes
        else if (pedido > 0 && SystemClock.elapsedRealtime() - pedido < 500) ajustes();
        else finish();
    }

    @Override
    protected void onActivityResult(int r, int c, Intent i) { if (puede()) volver(); else finish(); }

    @Override
    @SuppressWarnings("deprecation")
    public void finish() {
        Messenger chrome = getIntent().getParcelableExtra("messenger");
        if (chrome != null) {
            Message m = Message.obtain();
            Bundle b = new Bundle();
            b.putInt(Avisos.ESTADO, Avisos.estado(this, getIntent().getStringExtra(Avisos.CANAL)));
            m.setData(b);
            try { chrome.send(m); } catch (RemoteException e) { /* Chrome ya no está: preguntará al abrir */ }
            getIntent().removeExtra("messenger");
        }
        super.finish();
    }

    private boolean puede() { return Avisos.puede(this, getIntent().getStringExtra(Avisos.CANAL)); }

    private void ajustes() {
        startActivityForResult(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()), 2);
    }

    private void volver() {
        if (!getIntent().hasExtra("messenger")) startActivity(Vista.abrir(this, "amigos&avisos=2").addFlags(Intent.FLAG_ACTIVITY_CLEAR_TASK));
        finish();
    }
}
