package app.vercel.misemestre;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import java.util.TimeZone;

/** La clave de este celular y la última copia de los datos (privadas de la app). */
final class Datos {
    private static String texto;
    private static Modelo modelo;

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("widgets", Context.MODE_PRIVATE); }
    static boolean conectado(Context c) { return prefs(c).contains("clave"); }
    static long bajado(Context c) { return prefs(c).getLong("cuando", 0); }

    static boolean conectar(Context c, String clave) {
        if (clave == null || !clave.matches("[\\w-]{43}")) return false;
        prefs(c).edit().clear().putString("clave", clave).apply();
        return true;
    }

    static synchronized Modelo leer(Context c) {
        String s = prefs(c).getString("datos", null);
        if (s == null) return null;
        if (!s.equals(texto)) {
            try { modelo = new Modelo(s); texto = s; } catch (JSONException | RuntimeException e) { return null; }
        }
        JSONObject m = marcas(c);
        Set<String> hechas = new HashSet<>();
        for (String id : ids(m)) if (Math.abs(m.optInt(id)) == 1) hechas.add(id);
        modelo.hechas = hechas;
        return modelo;
    }

    /* Tareas marcadas desde el widget, hasta la siguiente copia: 1 hecha y 2 vuelta a pendiente, sin enviar; en negativo, ya enviadas.
     * Sin internet esperan aquí y salen con la próxima actualización. */
    private static JSONObject marcas(Context c) {
        try { return new JSONObject(prefs(c).getString("marcas", "{}")); } catch (JSONException e) { return new JSONObject(); }
    }
    private static List<String> ids(JSONObject m) {
        List<String> r = new ArrayList<>();
        for (Iterator<String> i = m.keys(); i.hasNext(); ) r.add(i.next());
        return r;
    }
    private static void anotar(Context c, JSONObject m, String id, int valor) {
        try { m.put(id, valor); } catch (JSONException e) { return; }
        prefs(c).edit().putString("marcas", m.toString()).apply();
    }

    static synchronized void marcar(Context c, String id) {
        JSONObject m = marcas(c);
        anotar(c, m, id, Math.abs(m.optInt(id)) == 1 ? 2 : 1);
    }

    private static final Object ENVIO = new Object();

    /** Envía lo marcado. false: algo quedó por enviar. Nunca en el hilo principal. */
    static boolean enviar(Context c) {
        synchronized (ENVIO) { // de a uno: marcar y desmarcar rápido llega en ese orden
            for (String id : ids(marcas(c))) {
                // si se vuelve a tocar durante el envío, se manda lo nuevo
                for (int v; (v = marcas(c).optInt(id)) > 0; ) {
                    String clave = prefs(c).getString("clave", null);
                    if (clave == null) return false;
                    HttpURLConnection h = null;
                    try {
                        h = pedir(clave, "/api/widget/hecho");
                        h.setRequestMethod("POST");
                        h.setDoOutput(true);
                        h.setRequestProperty("Content-Type", "application/json");
                        try (OutputStream o = h.getOutputStream()) { o.write(new JSONObject().put("id", id).put("hecho", v == 1).toString().getBytes(StandardCharsets.UTF_8)); }
                        if (h.getResponseCode() != 200) return false;
                    } catch (IOException | JSONException e) {
                        return false;
                    } finally {
                        if (h != null) h.disconnect();
                    }
                    synchronized (Datos.class) {
                        JSONObject m = marcas(c);
                        if (m.optInt(id) == v) anotar(c, m, id, -v);
                    }
                }
            }
        }
        return true;
    }

    private static HttpURLConnection pedir(String clave, String ruta) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(BuildConfig.WEB + ruta).openConnection();
        h.setConnectTimeout(8000);
        h.setReadTimeout(12000);
        h.setInstanceFollowRedirects(false); // la clave no viaja a otro sitio
        h.setRequestProperty("Authorization", "Bearer " + clave);
        return h;
    }

    /* ───────────── Fotos de Amigos ───────────── */

    private static File cara(Context c, String url) { return new File(new File(c.getFilesDir(), "caras"), Integer.toHexString(url.hashCode()) + "-" + url.length() + ".png"); }

    /** La foto ya guardada, o null: entonces van las iniciales. */
    static Bitmap cara(Context c, Modelo.Amigo a) {
        return a.foto == null ? null : BitmapFactory.decodeFile(cara(c, a.foto).getPath());
    }

    /** Guarda las fotos que falten, recortadas en cuadrado y pequeñas, y borra las de quien ya no está. Solo https. */
    private static void caras(Context c, Modelo m) {
        if (m != null && m.amigos == null) return;
        File dir = new File(c.getFilesDir(), "caras");
        if (!dir.isDirectory() && !dir.mkdirs()) return;
        java.util.Set<String> quedan = new HashSet<>();
        for (Modelo.Amigo a : m == null ? java.util.List.<Modelo.Amigo>of() : m.amigos) {
            if (a.foto == null || !a.foto.startsWith("https://")) continue;
            File f = cara(c, a.foto);
            quedan.add(f.getName());
            if (f.exists()) continue;
            HttpURLConnection h = null;
            try {
                h = (HttpURLConnection) new URL(a.foto).openConnection();
                h.setConnectTimeout(6000);
                h.setReadTimeout(8000);
                if (h.getResponseCode() != 200 || h.getContentLength() > 2_000_000) continue;
                ByteArrayOutputStream b = new ByteArrayOutputStream();
                try (InputStream i = h.getInputStream()) {
                    byte[] t = new byte[8192];
                    for (int n; (n = i.read(t)) > 0 && b.size() < 2_000_000; ) b.write(t, 0, n);
                }
                Bitmap x = BitmapFactory.decodeByteArray(b.toByteArray(), 0, b.size());
                if (x == null) continue;
                int lado = Math.min(x.getWidth(), x.getHeight());
                Bitmap y = Bitmap.createScaledBitmap(Bitmap.createBitmap(x, (x.getWidth() - lado) / 2, (x.getHeight() - lado) / 2, lado, lado), 128, 128, true);
                File tmp = new File(dir, f.getName() + ".tmp");
                try (FileOutputStream o = new FileOutputStream(tmp)) { y.compress(Bitmap.CompressFormat.PNG, 100, o); }
                if (!tmp.renameTo(f)) tmp.delete();
            } catch (IOException | RuntimeException e) {
                // sin foto: van las iniciales
            } finally {
                if (h != null) h.disconnect();
            }
        }
        File[] l = dir.listFiles();
        for (File f : l == null ? new File[0] : l) if (!quedan.contains(f.getName())) f.delete();
    }

    /** Trae los datos. Sin internet se queda la copia que había. Nunca en el hilo principal. */
    static void bajar(Context c) {
        String clave = prefs(c).getString("clave", null);
        if (clave == null) return;
        enviar(c); // primero lo marcado, para que la copia nueva ya lo traiga
        JSONObject antes = marcas(c);
        HttpURLConnection h = null;
        try {
            int tz = TimeZone.getDefault().getOffset(System.currentTimeMillis()) / 60000;
            h = pedir(clave, "/api/widget/datos?tz=" + tz);
            int r = h.getResponseCode();
            if (!clave.equals(prefs(c).getString("clave", null))) return; // se conectó otra cuenta mientras tanto
            if (r == 401) { prefs(c).edit().clear().apply(); caras(c, null); } // se desconectó desde la web: ni sus datos ni las fotos
            if (r != 200) { if (r == 401) Calendario.poner(c); return; }
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            try (InputStream i = h.getInputStream()) {
                byte[] t = new byte[8192];
                for (int n; (n = i.read(t)) > 0; ) b.write(t, 0, n);
            }
            String s = new String(b.toByteArray(), StandardCharsets.UTF_8);
            Modelo nuevo = new Modelo(s); // si no se entiende, no reemplaza la copia buena
            synchronized (Datos.class) {
                JSONObject m = marcas(c);
                // lo enviado antes de pedir la copia ya viene en ella; lo que se tocó después, no
                for (String id : ids(antes)) if (antes.optInt(id) < 0 && m.optInt(id) == antes.optInt(id)) m.remove(id);
                prefs(c).edit().putString("datos", s).putString("marcas", m.toString()).putLong("cuando", System.currentTimeMillis()).apply();
            }
            caras(c, nuevo);
        } catch (IOException | JSONException | RuntimeException e) {
            // sin red: queda la copia anterior
        } finally {
            if (h != null) h.disconnect();
        }
        Calendario.poner(c);
    }
}
