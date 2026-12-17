package app.vercel.misemestre;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONException;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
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
        return modelo;
    }

    /** Trae los datos. Sin internet se queda la copia que había. Nunca en el hilo principal. */
    static void bajar(Context c) {
        String clave = prefs(c).getString("clave", null);
        if (clave == null) return;
        HttpURLConnection h = null;
        try {
            int tz = TimeZone.getDefault().getOffset(System.currentTimeMillis()) / 60000;
            h = (HttpURLConnection) new URL(BuildConfig.WEB + "/api/widget/datos?tz=" + tz).openConnection();
            h.setConnectTimeout(8000);
            h.setReadTimeout(12000);
            h.setInstanceFollowRedirects(false); // la clave no viaja a otro sitio
            h.setRequestProperty("Authorization", "Bearer " + clave);
            int r = h.getResponseCode();
            if (!clave.equals(prefs(c).getString("clave", null))) return; // se conectó otra cuenta mientras tanto
            if (r == 401) prefs(c).edit().clear().apply(); // se desconectó desde la web
            if (r != 200) return;
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            try (InputStream i = h.getInputStream()) {
                byte[] t = new byte[8192];
                for (int n; (n = i.read(t)) > 0; ) b.write(t, 0, n);
            }
            String s = new String(b.toByteArray(), StandardCharsets.UTF_8);
            new Modelo(s); // si no se entiende, no reemplaza la copia buena
            prefs(c).edit().putString("datos", s).putLong("cuando", System.currentTimeMillis()).apply();
        } catch (IOException | JSONException | RuntimeException e) {
            // sin red: queda la copia anterior
        } finally {
            if (h != null) h.disconnect();
        }
    }
}
