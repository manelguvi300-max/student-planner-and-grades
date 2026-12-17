package app.vercel.misemestre;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.format.DateFormat;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.TextView;
import android.widget.Toast;

import java.util.Date;
import java.util.Locale;

/** Elegir widgets y agregarlos con un toque. Recibe de la web la clave de este celular (lib/android.ts). */
public class Galeria extends Activity {
    /** Medidas para apilar: la clave es el meta-data de cada widget en el manifiesto; null, la original. */
    private static final String[] MEDIDAS = {null, "t2x2", "t4x2", "t4x3", "t4x4", "t5x2", "t5x3", "t5x4"};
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
        if (Build.VERSION.SDK_INT >= 28) {
            findViewById(R.id.medidas).setVisibility(View.VISIBLE);
            findViewById(R.id.medida).setOnClickListener(x -> elegirMedida());
            rotularMedida();
        }
        recibir(getIntent());
    }

    private SharedPreferences ajustes() { return getSharedPreferences("galeria", MODE_PRIVATE); }
    private static String legible(String t) { return t == null ? "Original" : t.substring(1).replace("x", " × "); }
    private void rotularMedida() { ((Button) findViewById(R.id.medida)).setText("Tamaño: " + legible(ajustes().getString("medida", null))); }

    private boolean admite(Class<?> k, String t) {
        try { return getPackageManager().getReceiverInfo(new ComponentName(this, k), PackageManager.GET_META_DATA).metaData.containsKey(t); }
        catch (PackageManager.NameNotFoundException e) { return false; }
    }

    private void elegirMedida() {
        String antes = ajustes().getString("medida", null);
        CharSequence[] textos = new CharSequence[MEDIDAS.length];
        int actual = 0;
        for (int i = 0; i < MEDIDAS.length; i++) {
            int n = 0;
            for (Class<?> k : Widget.TODOS) if (MEDIDAS[i] != null && admite(k, MEDIDAS[i])) n++;
            textos[i] = MEDIDAS[i] == null ? "Original, cada uno con la suya" : legible(MEDIDAS[i]) + (n == Widget.TODOS.length ? ", todos" : ", " + n + " widgets");
            if (MEDIDAS[i] != null && MEDIDAS[i].equals(antes)) actual = i;
        }
        new AlertDialog.Builder(this).setTitle("Columnas × filas").setSingleChoiceItems(textos, actual, (d, i) -> { d.dismiss(); ponerMedida(MEDIDAS[i]); })
            .setNegativeButton("Cancelar", null).show();
    }

    private void ponerMedida(String t) {
        if (Build.VERSION.SDK_INT < 28) return;
        AppWidgetManager m = getSystemService(AppWidgetManager.class);
        for (Class<?> k : Widget.TODOS) m.updateAppWidgetProviderInfo(new ComponentName(this, k), t != null && admite(k, t) ? t : null);
        ajustes().edit().putString("medida", t).apply();
        rotularMedida();
        Widget.todos(getApplicationContext());
        Toast.makeText(this, t == null ? "Cada widget volvió a su tamaño original." : "Listo. Los que agregues ahora entran en " + legible(t) + ".", Toast.LENGTH_LONG).show();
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
