package app.vercel.misemestre;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import java.time.LocalDateTime;
import java.time.ZoneId;

/** Cambia los widgets justo cuando empieza o termina algo, tras reiniciar, y con el botón Actualizar. */
public class Reloj extends BroadcastReceiver {
    static final String ACTUALIZAR = "app.vercel.misemestre.ACTUALIZAR", TOCA = "app.vercel.misemestre.TOCA";
    static volatile boolean cargando;

    @Override
    public void onReceive(Context c, Intent i) {
        if (!ACTUALIZAR.equals(i.getAction())) { Widget.todos(c); Sincroniza.cadaTanto(c); return; }
        if (cargando) return;
        cargando = true;
        PendingResult r = goAsync();
        Widget.todos(c);
        new Thread(() -> { try { Datos.bajar(c); } finally { cargando = false; Widget.todos(c); r.finish(); } }).start();
    }

    static void programar(Context c) {
        Modelo m = Datos.leer(c);
        AlarmManager a = c.getSystemService(AlarmManager.class);
        PendingIntent p = PendingIntent.getBroadcast(c, 0, new Intent(c, Reloj.class).setAction(TOCA), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        if (m == null || !Widget.hay(c)) { a.cancel(p); return; }
        long ms = m.cambio(LocalDateTime.now()).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli() + 500;
        // RTC sin WAKEUP: con la pantalla apagada espera a que la enciendas, así no gasta batería
        if (Build.VERSION.SDK_INT < 31 || a.canScheduleExactAlarms()) a.setExact(AlarmManager.RTC, ms, p); else a.set(AlarmManager.RTC, ms, p);
    }
}
