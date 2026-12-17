package app.vercel.misemestre;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.widget.RemoteViews;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;

/** Los widgets. Cada uno se dibuja para el tamaño exacto que tiene en la pantalla (Vista). */
public class Widget extends AppWidgetProvider {
    public static class Termina extends Widget {}
    public static class Ahora extends Widget {}
    public static class Hoy extends Widget {}
    public static class Semana extends Widget {}
    public static class Agenda extends Widget {}
    public static class Cuenta extends Widget {}
    public static class Mes extends Widget {}
    public static class Promedio extends Widget {}
    public static class Notas extends Widget {}
    public static class Faltas extends Widget {}
    public static class Enfoque extends Widget {}
    public static class Resumen extends Widget {}
    public static class Accesos extends Widget {}
    public static class Tareas extends Widget {}
    public static class Agregar extends Widget {}
    public static class Linea extends Widget {}
    public static class Examenes extends Widget {}
    public static class Constancia extends Widget {}
    public static class Amigos extends Widget {}

    static final Class<?>[] TODOS = {Termina.class, Hoy.class, Semana.class, Ahora.class, Linea.class, Amigos.class, Resumen.class, Tareas.class, Agenda.class, Examenes.class, Cuenta.class, Mes.class, Agregar.class,
        Promedio.class, Notas.class, Faltas.class, Enfoque.class, Constancia.class, Accesos.class};

    static String nombre(Class<?> k) { return k.getName().substring(k.getName().lastIndexOf('$') + 1); }
    private static int[] ids(Context c, Class<?> k) { return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, k)); }

    static boolean hay(Context c) {
        for (Class<?> k : TODOS) if (ids(c, k).length > 0) return true;
        return false;
    }

    static boolean hay(Context c, Class<?> k) { return ids(c, k).length > 0; }

    static void todos(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (Class<?> k : TODOS) for (int id : ids(c, k)) pinta(c, m, k, id);
        Reloj.programar(c);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) pinta(c, m, getClass(), id);
        Reloj.programar(c);
        Sincroniza.cadaTanto(c);
        if (System.currentTimeMillis() - Datos.bajado(c) > 900_000) Sincroniza.pronto(c);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { pinta(c, m, getClass(), id); }

    @Override
    public void onDisabled(Context c) { Reloj.programar(c); Sincroniza.cadaTanto(c); }

    private static void pinta(Context c, AppWidgetManager m, Class<?> k, int id) {
        Bundle o = m.getAppWidgetOptions(id);
        Vista v = new Vista(c, nombre(k));
        ArrayList<SizeF> t = Build.VERSION.SDK_INT >= 31 ? o.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES) : null;
        RemoteViews r;
        if (Build.VERSION.SDK_INT >= 31 && t != null && !t.isEmpty()) {
            Map<SizeF, RemoteViews> por = new HashMap<>();
            for (SizeF s : t) if (por.size() < 6) por.put(s, v.de((int) s.getWidth(), (int) s.getHeight()));
            r = new RemoteViews(por);
        } else {
            int a = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), A = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH);
            int h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT), H = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
            r = a <= 0 || H <= 0 ? v.de(250, 180) : A <= 0 || h <= 0 ? v.de(a, H) : new RemoteViews(v.de(A, h), v.de(a, H)); // acostado, de pie
        }
        m.updateAppWidget(id, r);
        if (v.lista()) m.notifyAppWidgetViewDataChanged(id, R.id.lista);
    }
}
