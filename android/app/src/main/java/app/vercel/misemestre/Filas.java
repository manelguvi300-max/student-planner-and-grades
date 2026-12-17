package app.vercel.misemestre;

import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import java.util.List;

/** Las filas de los widgets con lista (se pueden deslizar). La dirección dice cuál y qué ancho: filas:Agenda/250 */
public class Filas extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent i) {
        String[] p = i.getData().getSchemeSpecificPart().split("/");
        return new Fabrica(getApplicationContext(), p[0], Integer.parseInt(p[1]));
    }

    private static final class Fabrica implements RemoteViewsFactory {
        private final Context c;
        private final String tipo;
        private final int ancho;
        private List<Fila> filas = List.of();
        private Vista v;

        Fabrica(Context c, String tipo, int ancho) { this.c = c; this.tipo = tipo; this.ancho = ancho; }

        @Override public void onCreate() {}
        @Override public void onDestroy() {}
        @Override public void onDataSetChanged() { v = new Vista(c, tipo); filas = v.filas(ancho); }
        @Override public int getCount() { return filas.size(); }
        @Override public RemoteViews getViewAt(int i) { return i < filas.size() ? v.fila(filas.get(i), true) : getLoadingView(); }
        @Override public RemoteViews getLoadingView() { return new RemoteViews(c.getPackageName(), R.layout.fila_vacia); }
        @Override public int getViewTypeCount() { return 3; }
        @Override public long getItemId(int i) { return i; }
        @Override public boolean hasStableIds() { return true; }
    }
}
