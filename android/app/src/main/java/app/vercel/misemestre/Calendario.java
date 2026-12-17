package app.vercel.misemestre;

import android.Manifest;
import android.accounts.Account;
import android.accounts.AccountManager;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentProviderOperation;
import android.content.ContentProviderResult;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.CalendarContract;
import android.provider.CalendarContract.Calendars;
import android.provider.CalendarContract.Events;
import android.provider.Settings;
import android.widget.Toast;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/**
 * Las clases y los pendientes en el calendario del celular. Van en un calendario propio, «Mi semestre», de una cuenta que solo vive en este
 * celular y es de solo lectura: se cambia en la app y aquí se rehace. Solo se pide permiso de escribir, así que los demás
 * calendarios ni se leen ni se tocan. La pantalla es una ventanita sobre la app; la abre la web con las fechas elegidas
 * (components/calendario-dialog.tsx).
 */
public class Calendario extends Activity {
    private static final String CUENTA = "Mi semestre", TIPO = "app.vercel.misemestre", PERMISO = Manifest.permission.WRITE_CALENDAR;
    private static final Account YO = new Account(CUENTA, TIPO);
    private long pedido;

    /* ───────────── Escribir ───────────── */

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("calendario", MODE_PRIVATE); }
    private static boolean puede(Context c) { return c.checkSelfPermission(PERMISO) == PackageManager.PERMISSION_GRANTED; }
    static boolean activo(Context c) { return prefs(c).getBoolean("activo", false); }

    /** Un calendario local solo lo puede crear y borrar quien se presenta como su sincronizador. */
    private static Uri mio(Uri u) {
        return u.buildUpon().appendQueryParameter(CalendarContract.CALLER_IS_SYNCADAPTER, "true")
            .appendQueryParameter(Calendars.ACCOUNT_NAME, CUENTA).appendQueryParameter(Calendars.ACCOUNT_TYPE, TIPO).build();
    }

    /** El nuestro y el local de la 1.6, que Google Calendar no mostraba. */
    private static void borrar(Context c) {
        for (String tipo : new String[]{TIPO, CalendarContract.ACCOUNT_TYPE_LOCAL})
            c.getContentResolver().delete(CalendarContract.Calendars.CONTENT_URI.buildUpon().appendQueryParameter(CalendarContract.CALLER_IS_SYNCADAPTER, "true")
                .appendQueryParameter(Calendars.ACCOUNT_NAME, CUENTA).appendQueryParameter(Calendars.ACCOUNT_TYPE, tipo).build(),
                Calendars.ACCOUNT_NAME + "=? AND " + Calendars.ACCOUNT_TYPE + "=?", new String[]{CUENTA, tipo});
    }

    /** La cuenta del celular que lo muestra en todas las apps de calendario (Cuenta.java). */
    private static void cuenta(Context c) {
        AccountManager am = AccountManager.get(c);
        if (am.getAccountsByType(TIPO).length == 0)
            am.addAccountExplicitly(YO, null, null, Collections.singletonMap(AccountManager.PACKAGE_NAME_KEY_LEGACY_VISIBLE, AccountManager.VISIBILITY_VISIBLE));
    }

    /** La quitaron desde los ajustes del celular: Android ya borra el calendario. */
    static void olvidar(Context c) { prefs(c).edit().clear().apply(); }

    /** Lo quita del celular con todo lo que tenía. */
    private static synchronized void quitar(Context c) {
        olvidar(c);
        try { if (puede(c)) borrar(c); } catch (RuntimeException e) { /* sin calendario en el celular */ }
        AccountManager.get(c).removeAccountExplicitly(YO);
    }

    /** Deja el calendario igual que la última copia de los datos. false: no se pudo. Nunca en el hilo principal. */
    static synchronized boolean poner(Context c) {
        if (!activo(c)) return false;
        if (!Datos.conectado(c)) { quitar(c); return false; } // cerró sesión
        Modelo m = Datos.leer(c);
        if (m == null || !puede(c)) return false;
        ContentResolver r = c.getContentResolver();
        SharedPreferences p = prefs(c);
        try {
            ContentValues cal = new ContentValues();
            cal.put(Calendars.CALENDAR_COLOR, m.acento[0]);
            cuenta(c);
            long id = p.getLong("cal", -1); // «id» era el local de la 1.6: se cambia por el de la cuenta
            // el renglón se conserva, para respetar si lo ocultaste; si lo borraste desde otra app, se crea otro
            boolean sigue = id >= 0 && r.update(mio(ContentUris.withAppendedId(Calendars.CONTENT_URI, id)), cal, null, null) > 0;
            if (!sigue) {
                borrar(c); // uno viejo, de antes de borrar los datos de la app, o el local de la 1.6
                cal.put(Calendars.ACCOUNT_NAME, CUENTA);
                cal.put(Calendars.ACCOUNT_TYPE, TIPO);
                cal.put(Calendars.NAME, CUENTA);
                cal.put(Calendars.CALENDAR_DISPLAY_NAME, CUENTA);
                cal.put(Calendars.OWNER_ACCOUNT, CUENTA);
                cal.put(Calendars.CALENDAR_ACCESS_LEVEL, Calendars.CAL_ACCESS_READ);
                cal.put(Calendars.CALENDAR_TIME_ZONE, ZoneId.systemDefault().getId());
                cal.put(Calendars.SYNC_EVENTS, 1);
                cal.put(Calendars.VISIBLE, 1);
                Uri u = r.insert(mio(Calendars.CONTENT_URI), cal);
                if (u == null) return false;
                id = ContentUris.parseId(u);
            }
            // las fechas elegidas valen para el semestre que estaba activo; si cambia, 16 semanas desde hoy
            LocalDate hoy = LocalDate.now(), desde = fecha(p.getString("desde", null)), hasta = fecha(p.getString("hasta", null));
            String de = p.getString("semestre", m.semestreId);
            if (desde == null || hasta == null || !de.equals(m.semestreId)) { desde = hoy; hasta = hoy.plusWeeks(16).minusDays(1); }

            List<ContentValues> todo = eventos(m, id, desde, hasta);
            String huella = todo.toString();
            p.edit().putLong("cal", id).putString("semestre", m.semestreId).putString("desde", desde.toString()).putString("hasta", hasta.toString()).apply();
            if (sigue && huella.equals(p.getString("huella", null))) return true; // nada cambió
            p.edit().remove("huella").apply(); // hasta terminar
            ArrayList<ContentProviderOperation> ops = new ArrayList<>();
            ops.add(ContentProviderOperation.newDelete(mio(Events.CONTENT_URI)).withSelection(Events.CALENDAR_ID + "=?", new String[]{"" + id}).build());
            for (ContentValues v : todo) ops.add(ContentProviderOperation.newInsert(mio(Events.CONTENT_URI)).withValues(v).build());
            ContentProviderResult[] hecho = r.applyBatch(CalendarContract.AUTHORITY, ops); // todo o nada
            if (hecho.length == ops.size()) p.edit().putString("huella", huella).apply();
            return true;
        } catch (Exception e) { // permiso retirado o un calendario que no lo admite
            return false;
        }
    }

    private static List<ContentValues> eventos(Modelo m, long cal, LocalDate desde, LocalDate fin) {
        ZoneId z = ZoneId.systemDefault();
        String hasta = fin.atTime(23, 59).atZone(z).withZoneSameInstant(ZoneOffset.UTC).format(DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'"));
        List<ContentValues> r = new ArrayList<>();
        for (Modelo.Clase c : m.clases) {
            LocalDate primera = desde.plusDays((c.dia - Modelo.dia(desde) + 7) % 7);
            if (primera.isAfter(fin)) continue;
            ContentValues v = evento(cal, c.m.nombre, c.m);
            v.put(Events.DTSTART, ms(primera.atStartOfDay().plusMinutes(c.ini), z));
            v.put(Events.DURATION, "P" + (c.fin - c.ini) * 60 + "S");
            v.put(Events.RRULE, "FREQ=WEEKLY;UNTIL=" + hasta);
            v.put(Events.EVENT_TIMEZONE, z.getId());
            if (!c.salon.isEmpty()) v.put(Events.EVENT_LOCATION, c.salon);
            r.add(v);
        }
        for (Modelo.Evento e : m.pendientes(LocalDateTime.now())) {
            ContentValues v = evento(cal, e.titulo, e.m);
            v.put(Events.DESCRIPTION, e.m == null || e.m.nombre.equals(e.titulo) ? e.tipo : e.tipo + " · " + e.m.nombre);
            if (e.hora < 0) {
                v.put(Events.ALL_DAY, 1); // los de todo el día van en UTC, lo exige Android
                v.put(Events.DTSTART, ms(e.fecha.atStartOfDay(), ZoneOffset.UTC));
                v.put(Events.DTEND, ms(e.fecha.plusDays(1).atStartOfDay(), ZoneOffset.UTC));
                v.put(Events.EVENT_TIMEZONE, "UTC");
            } else {
                v.put(Events.DTSTART, ms(e.fecha.atStartOfDay().plusMinutes(e.hora), z));
                v.put(Events.DTEND, ms(e.fecha.atStartOfDay().plusMinutes(e.fin > e.hora ? e.fin : e.hora + 60), z));
                v.put(Events.EVENT_TIMEZONE, z.getId());
            }
            r.add(v);
        }
        return r;
    }

    private static LocalDate fecha(String s) {
        try { return s == null ? null : LocalDate.parse(s); } catch (RuntimeException e) { return null; }
    }

    private static ContentValues evento(long cal, String titulo, Modelo.Materia m) {
        ContentValues v = new ContentValues();
        v.put(Events.CALENDAR_ID, cal);
        v.put(Events.TITLE, titulo);
        if (m != null) v.put(Events.EVENT_COLOR, m.borde);
        return v;
    }

    private static long ms(LocalDateTime t, ZoneId z) { Instant i = t.atZone(z).toInstant(); return i.toEpochMilli(); }

    /* ───────────── La ventanita ───────────── */

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (b != null) { // se giró o cambió el tema: si falta la respuesta del permiso, llega sola
            pedido = b.getLong("pedido");
            if (pedido == 0) mostrar();
            return;
        }
        String clave = getIntent().getStringExtra("clave");
        if (clave != null) Datos.conectar(this, clave);
        getIntent().removeExtra("clave");
        LocalDate desde = fecha(getIntent().getStringExtra("desde")), hasta = fecha(getIntent().getStringExtra("hasta"));
        if (desde != null && hasta != null && !hasta.isBefore(desde)) prefs(this).edit().putString("desde", desde.toString()).putString("hasta", hasta.toString()).remove("semestre").apply();
        mostrar();
    }

    @Override
    protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); b.putLong("pedido", pedido); }

    private AlertDialog.Builder ventana(String titulo, String texto) {
        return new AlertDialog.Builder(this).setTitle(titulo).setMessage(texto).setOnCancelListener(d -> finish());
    }

    private void mostrar() {
        if (!Datos.conectado(this)) {
            ventana("Conecta tu cuenta", "Este celular no está conectado a tu cuenta de Mi semestre. Actívalo y vuelve a intentarlo.")
                .setPositiveButton("Conectar", (d, i) -> { startActivity(Vista.abrir(this, Vista.CONECTAR).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TASK)); finish(); })
                .setNegativeButton("Ahora no", (d, i) -> finish()).show();
        } else if (puede(this)) activar();
        else { // la web ya explicó qué va a pasar: sigue el permiso
            pedido = SystemClock.elapsedRealtime();
            requestPermissions(new String[]{PERMISO}, 1);
        }
    }

    @Override
    public void onRequestPermissionsResult(int r, String[] p, int[] dado) {
        boolean solo = SystemClock.elapsedRealtime() - pedido < 500; // tras dos negativas Android responde solo, sin preguntar
        pedido = 0;
        if (puede(this)) activar();
        else if (solo) ventana("Falta el permiso", "En los ajustes de la app, entra a Permisos y permite Calendario.")
            .setPositiveButton("Abrir ajustes", (d, i) -> { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null))); finish(); })
            .setNegativeButton("Ahora no", (d, i) -> finish()).show();
        else finish();
    }

    private void activar() {
        Context c = getApplicationContext();
        prefs(c).edit().putBoolean("activo", true).apply();
        AlertDialog espera = new AlertDialog.Builder(this).setMessage("Llevando tu semestre al calendario…").setCancelable(false).show();
        new Thread(() -> {
            Datos.bajar(c); // al terminar lo escribe (Calendario.poner)
            boolean listo = poner(c);
            Modelo m = Datos.leer(c);
            Sincroniza.cadaTanto(c);
            runOnUiThread(() -> {
                if (isDestroyed()) return;
                espera.dismiss();
                if (!listo) {
                    ventana("Aún no se pudo", m == null ? "No pudimos traer tus datos. Se intentará de nuevo cuando haya internet." : "El calendario de este celular no lo permitió. Puedes descargar tu horario desde la web.")
                        .setPositiveButton("Entendido", (d, i) -> finish()).show();
                    return;
                }
                int n = m.clases.size(), k = m.pendientes(LocalDateTime.now()).size();
                LocalDate hasta = fecha(prefs(c).getString("hasta", null));
                ventana("En tu calendario", n + (n == 1 ? " clase" : " clases") + " por semana hasta el " + hasta.format(DateTimeFormatter.ofPattern("d 'de' MMMM 'de' yyyy", new Locale("es")))
                    + " y " + k + (k == 1 ? " pendiente." : " pendientes.") + "\n\nSi cambias algo en Mi semestre, aquí se actualiza solo.")
                    .setPositiveButton("Ver calendario", (d, i) -> ver())
                    .setNeutralButton("Quitar", (d, i) -> {
                        new Thread(() -> { quitar(c); Sincroniza.cadaTanto(c); }).start();
                        Toast.makeText(c, "Se quitó de tu calendario.", Toast.LENGTH_SHORT).show();
                        finish();
                    })
                    .setNegativeButton("Cerrar", (d, i) -> finish()).show();
            });
        }).start();
    }

    private void ver() {
        try { startActivity(new Intent(Intent.ACTION_VIEW, ContentUris.appendId(CalendarContract.CONTENT_URI.buildUpon().appendPath("time"), System.currentTimeMillis()).build())); }
        catch (RuntimeException e) { Toast.makeText(this, "Abre la app de calendario de tu celular.", Toast.LENGTH_LONG).show(); }
        finish();
    }
}
