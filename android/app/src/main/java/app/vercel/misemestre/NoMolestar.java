package app.vercel.misemestre;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.AlertDialog;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;

/**
 * Enfoque (components/focus.tsx): mientras la sesión está en pantalla, el celular en No molestar. La web abre
 * misemestresilencio://poner (con la hora de terminar) al empezar y misemestresilencio://quitar al salir de la pantalla.
 * Si la persona sale de la app sin cerrar la sesión, una alarma lo quita a la hora de terminar.
 * Solo se toca si estaba apagado: si la persona ya tenía No molestar, se queda como lo tenía.
 */
public class NoMolestar extends Activity {
    private long hasta;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (b != null) return; // ya se preguntó: falta volver de los ajustes
        Uri u = getIntent().getData();
        try { hasta = Long.parseLong(getIntent().getStringExtra("hasta")); } catch (Exception e) { hasta = 0; }
        if (u == null || !"poner".equals(u.getHost()) || hasta <= System.currentTimeMillis()) { quitar(this); finish(); return; }
        if (puede(this)) { poner(this, hasta); finish(); return; }
        if (prefs(this).getBoolean("noPreguntar", false)) { finish(); return; }
        boolean noche = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        new AlertDialog.Builder(this, noche ? android.R.style.Theme_DeviceDefault_Dialog_Alert : android.R.style.Theme_DeviceDefault_Light_Dialog_Alert)
            .setTitle("¿Silenciar avisos mientras estudias?")
            .setMessage("Mi semestre puede poner tu celular en No molestar durante cada sesión de Enfoque y quitarlo al terminar. Para eso, en la siguiente pantalla activa el permiso de Mi semestre.")
            .setPositiveButton("Permitir", (d, w) -> startActivityForResult(new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS), 1))
            .setNegativeButton("Ahora no", (d, w) -> { prefs(this).edit().putBoolean("noPreguntar", true).apply(); finish(); })
            .setOnCancelListener(d -> finish())
            .show();
    }

    @Override
    protected void onActivityResult(int r, int c, Intent i) {
        if (puede(this) && hasta > System.currentTimeMillis()) poner(this, hasta);
        finish();
    }

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("nomolestar", MODE_PRIVATE); }
    static boolean puede(Context c) { return c.getSystemService(NotificationManager.class).isNotificationPolicyAccessGranted(); }

    static void poner(Context c, long hasta) {
        NotificationManager n = c.getSystemService(NotificationManager.class);
        SharedPreferences p = prefs(c);
        if (!p.getBoolean("activo", false) && n.getCurrentInterruptionFilter() != NotificationManager.INTERRUPTION_FILTER_ALL) return; // ya lo tenía: no se toca
        n.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY); // como el No molestar de la persona: deja pasar lo que ella permite
        p.edit().putBoolean("activo", true).putLong("hasta", hasta).apply();
        AlarmManager a = c.getSystemService(AlarmManager.class);
        try { a.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, hasta, fin(c)); }
        catch (SecurityException e) { a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, hasta, fin(c)); }
    }

    static void quitar(Context c) {
        SharedPreferences p = prefs(c);
        if (!p.getBoolean("activo", false)) return;
        p.edit().putBoolean("activo", false).apply();
        c.getSystemService(AlarmManager.class).cancel(fin(c));
        if (puede(c)) c.getSystemService(NotificationManager.class).setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL);
    }

    /** Tras reiniciar se pierde la alarma: se vuelve a poner, o se quita si la sesión ya terminó (lo llama Reloj). */
    static void revisar(Context c) {
        SharedPreferences p = prefs(c);
        if (!p.getBoolean("activo", false)) return;
        long hasta = p.getLong("hasta", 0);
        if (hasta > System.currentTimeMillis()) poner(c, hasta); else quitar(c);
    }

    private static PendingIntent fin(Context c) {
        return PendingIntent.getBroadcast(c, 0, new Intent(c, Fin.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** A la hora de terminar la sesión. */
    public static class Fin extends BroadcastReceiver {
        @Override
        public void onReceive(Context c, Intent i) { quitar(c); }
    }
}
