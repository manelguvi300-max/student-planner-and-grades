package app.vercel.misemestre;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/** Trae los datos en segundo plano: cada 4 horas y un momento después de usar la app. Sin widgets puestos ni calendario no hace nada. */
public class Sincroniza extends JobService {
    private static final long HORA = 3_600_000L;

    private static JobInfo.Builder trabajo(Context c, int id) {
        return new JobInfo.Builder(id, new ComponentName(c, Sincroniza.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY);
    }

    private static boolean hace(Context c) { return Widget.hay(c) || Calendario.activo(c); }

    /** La web guarda los cambios unos segundos después: se espera un poco. */
    static void pronto(Context c) {
        if (Datos.conectado(c) && hace(c)) c.getSystemService(JobScheduler.class).schedule(trabajo(c, 2).setMinimumLatency(4000).setOverrideDeadline(20_000).build());
    }

    static void cadaTanto(Context c) {
        JobScheduler s = c.getSystemService(JobScheduler.class);
        if (!hace(c)) s.cancel(1);
        else if (s.getPendingJob(1) == null) s.schedule(trabajo(c, 1).setPeriodic(4 * HORA, HORA).setPersisted(true).build());
    }

    @Override
    public boolean onStartJob(JobParameters p) {
        new Thread(() -> { Datos.bajar(this); Widget.todos(this); jobFinished(p, false); }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters p) { return false; }
}
