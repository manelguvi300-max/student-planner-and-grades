package app.vercel.misemestre;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.text.format.DateFormat;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.TextView;

import java.util.Date;
import java.util.Locale;

/** Elegir widgets y agregarlos con un toque. Recibe de la web la clave de este celular (lib/android.ts). */
public class Galeria extends Activity {
    private boolean puede;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        setContentView(R.layout.galeria);
        ViewGroup cuerpo = findViewById(R.id.cuerpo);
        AppWidgetManager m = getSystemService(AppWidgetManager.class);
        puede = m.isRequestPinAppWidgetSupported();
        for (Class<?> k : Widget.TODOS) for (AppWidgetProviderInfo i : m.getInstalledProvidersForPackage(getPackageName(), null)) {
            if (!i.provider.getClassName().equals(k.getName())) continue;
            View v = getLayoutInflater().inflate(R.layout.galeria_item, cuerpo, false);
            String nombre = i.loadLabel(getPackageManager());
            ((ImageView) v.findViewById(R.id.muestra)).setImageResource(i.previewImage);
            ((TextView) v.findViewById(R.id.titulo)).setText(nombre);
            ((TextView) v.findViewById(R.id.sub)).setText(getResources().getIdentifier("d_" + Widget.nombre(k).toLowerCase(Locale.ROOT), "string", getPackageName()));
            Button a = v.findViewById(R.id.agregar);
            a.setContentDescription("Agregar " + nombre + " a la pantalla de inicio");
            a.setVisibility(puede ? View.VISIBLE : View.GONE);
            a.setOnClickListener(x -> m.requestPinAppWidget(i.provider, null, null));
            cuerpo.addView(v);
        }
        findViewById(R.id.conectar).setOnClickListener(x -> {
            startActivity(Vista.abrir(this, Datos.conectado(this) ? "hoy" : Vista.CONECTAR));
            finish();
        });
        recibir(getIntent());
    }

    @Override
    protected void onNewIntent(Intent i) { super.onNewIntent(i); recibir(i); }

    private void recibir(Intent i) {
        Uri u = i.getData();
        if (u == null || !"conectar".equals(u.getHost()) || !Datos.conectar(this, i.getStringExtra("clave"))) { mostrar(); return; }
        i.removeExtra("clave"); // al girar la pantalla no se conecta otra vez
        estado("Conectando con tu cuenta…");
        new Thread(() -> { Datos.bajar(getApplicationContext()); Widget.todos(getApplicationContext()); runOnUiThread(this::mostrar); }).start();
    }

    private void mostrar() {
        if (isDestroyed()) return;
        Modelo m = Datos.leer(this);
        boolean con = Datos.conectado(this);
        estado(!con ? "Conecta tu cuenta para que muestren tu semestre." : m == null ? "No pudimos traer tus datos. Se intentará de nuevo cuando haya internet."
            : "Conectado" + (m.nombre.isEmpty() ? "" : " como " + m.nombre) + ". Actualizado a las " + DateFormat.getTimeFormat(this).format(new Date(Datos.bajado(this))) + ". "
                + (puede ? "Toca uno para agregarlo; después, mantenlo pulsado para moverlo o cambiarle el tamaño." : "Para agregarlos, mantén pulsada la pantalla de inicio, entra a Widgets y busca Mi semestre."));
        Button b = findViewById(R.id.conectar);
        b.setText(con ? "Volver a la app" : "Conectar mi cuenta");
        b.setVisibility(View.VISIBLE);
    }

    private void estado(String s) { ((TextView) findViewById(R.id.sub)).setText(s); }
}
