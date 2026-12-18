package app.vercel.misemestre;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import java.time.LocalDateTime;
import java.time.ZoneId;

/** Cambia los widgets justo cuando empieza o termina algo, tras reiniciar, con el botón Actualizar y al marcar una tarea. */
public class Reloj extends BroadcastReceiver {
    static final String ACTUALIZAR = "app.vercel.misemestre.ACTUALIZAR", TOCA = "app.vercel.misemestre.TOCA", MARCAR = "app.vercel.misemestre.MARCAR";
    static volatile boolean cargando;

    @Override
    public void onReceive(Context c, Intent i) {
        if (MARCAR.equals(i.getAction()) && i.getData() != null) { // tocaste el círculo de una tarea
            Datos.marcar(c, i.getData().getSchemeSpecificPart());
            Widget.todos(c);
            PendingResult p = goAsync();
            new Thread(() -> { try { if (!Datos.enviar(c)) Sincroniza.pronto(c); } finally { p.finish(); } }).start();
            return;
        }
        if (Intent.ACTION_BOOT_COMPLETED.equals(i.getAction())) NoMolestar.revisar(c);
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
        long ms = m.cambio(LocalDateTime.now(), Widget.hay(c, Widget.Linea.class), Widget.hay(c, Widget.Amigos.class)).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli() + 500;
        // RTC sin WAKEUP: con la pantalla apagada espera a que la enciendas, así no gasta batería
        if (Build.VERSION.SDK_INT < 31 || a.canScheduleExactAlarms()) a.setExact(AlarmManager.RTC, ms, p); else a.set(AlarmManager.RTC, ms, p);
    }
}
