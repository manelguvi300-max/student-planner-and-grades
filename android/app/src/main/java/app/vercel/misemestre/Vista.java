package app.vercel.misemestre;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Paint;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.RemoteViews;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.Function;

/** Arma un widget para un tamaño dado (en dp). Lo que no cabe se quita; nada se encoge hasta no leerse. */
final class Vista {
    private static final String[] MESES = {"enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"};
    private static final String[] LARGOS = {"lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"};

    final Context c;
    final String tipo;
    final Modelo m;
    private final LocalDateTime ahora = LocalDateTime.now();
    private final LocalDate hoy = ahora.toLocalDate();
    private final boolean noche;
    private final float letra;

    Vista(Context c, String tipo) {
        this.c = c;
        this.tipo = tipo;
        m = Datos.leer(c);
        Configuration f = c.getResources().getConfiguration();
        noche = (f.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        letra = Math.max(1, f.fontScale);
    }

    boolean lista() { return tipo.equals("Hoy") || tipo.equals("Agenda") || tipo.equals("Notas") || tipo.equals("Faltas"); }

    RemoteViews de(int w, int h) {
        if (tipo.equals("Accesos") || tipo.equals("Agregar")) return accesos(w, h); // no necesitan datos
        if (m == null) return aviso(w, h);
        switch (tipo) {
            case "Termina": case "Ahora": return clase(w, h);
            case "Semana": return dibujo(w, h, "Semana", m.semestre, "horario", "Tu horario de la semana, " + m.clases.size() + " clases", (a, b) -> n -> new Dibujo(c, m, a, b, n).semana(m, ahora));
            case "Mes": return dibujo(w, h, mayus(MESES[hoy.getMonthValue() - 1]), String.valueOf(hoy.getYear()), "examenes", "Calendario del mes con tu agenda", (a, b) -> n -> new Dibujo(c, m, a, b, n).mes(m.pendientes(ahora), hoy));
            case "Cuenta": return cuenta(w, h);
            case "Promedio": return promedio(w, h);
            case "Enfoque": return enfoque(w, h);
            case "Resumen": return resumen(w, h);
            case "Tareas": return tareas(w, h);
            case "Linea": return linea(w, h);
            case "Examenes": return examenes(w, h);
            case "Constancia": return constancia(w, h);
            case "Amigos": return amigos(w, h);
            default: return listado(w, h);
        }
    }

    /* ───────────── Piezas ───────────── */

    private RemoteViews rv(int layout) { return new RemoteViews(c.getPackageName(), layout); }
    private static void ver(RemoteViews v, int id, boolean si) { v.setViewVisibility(id, si ? View.VISIBLE : View.GONE); }
    private static void poner(RemoteViews v, int id, String s) { ver(v, id, s != null && !s.isEmpty()); v.setTextViewText(id, s == null ? "" : s); }
    private static void tam(RemoteViews v, int id, float sp) { v.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_SP, sp); }
    private int dp(float n) { return Math.round(n * c.getResources().getDisplayMetrics().density); }

    /** Color para claro y oscuro: desde Android 12 el sistema cambia solo; antes, se usa el de este momento. */
    private void color(RemoteViews v, int id, String metodo, int claro, int oscuro) {
        if (Build.VERSION.SDK_INT >= 31) v.setColorInt(id, metodo, claro, oscuro); else v.setInt(id, metodo, noche ? oscuro : claro);
    }

    private void tono(RemoteViews v, int id, int color) {
        if (Build.VERSION.SDK_INT >= 31) v.setColor(id, "setTextColor", color); else v.setTextColor(id, c.getColor(color));
    }

    private void barra(RemoteViews v, Modelo.Materia x, int valor, boolean bloque) {
        v.setInt(R.id.barra_va, "setImageLevel", valor * 100);
        v.setInt(R.id.barra_va, "setColorFilter", x.borde);
        // en un bloque, el riel es del mismo tono de la materia: que no brille
        if (bloque) color(v, R.id.barra_fondo, "setColorFilter", Dibujo.riel(x, false), Dibujo.riel(x, true));
        else color(v, R.id.barra_fondo, "setColorFilter", 0xFFEDEDED, 0xFF242424);
    }

    private static String rato(int t) { return t < 60 ? t + " min" : t / 60 + " h" + (t % 60 > 0 ? " " + t % 60 + " min" : ""); }

    /** La clase en curso: lo que queda, en minutos y en voz baja, y una barra fina. Nada de segundos corriendo en la lista. */
    private void enCurso(Fila f, Modelo.Cuando x, int w) {
        int t = Math.max(1, x.c.fin - Modelo.min(ahora));
        f.ahora = x;
        f.barra = Math.round(100 * x.parte(ahora));
        f.sub = unir(w < 300 ? null : x.c.salon, (w < 210 && letra > 1.1f ? "" : t == 1 || t / 60 == 1 ? "queda " : "quedan ") + rato(t));
        if (w < 300 || x.c.salon == null || x.c.salon.isEmpty()) f.sub = mayus(f.sub);
        if (w < 210) f.izq1 = f.izq2 = null; // angosto: el nombre necesita el ancho
    }

    private void pieza(RemoteViews v, Modelo.Materia x) {
        ver(v, R.id.pieza, x != null);
        ver(v, R.id.pieza_borde, x != null);
        if (x == null) return;
        color(v, R.id.pieza, "setColorFilter", Dibujo.bloque(x, false), Dibujo.bloque(x, true));
        color(v, R.id.pieza_borde, "setColorFilter", x.borde, x.borde);
    }

    private void imagen(RemoteViews v, int id, Function<Boolean, Dibujo> f) {
        if (Build.VERSION.SDK_INT >= 31) v.setIcon(id, "setImageIcon", Icon.createWithBitmap(f.apply(false).mapa), Icon.createWithBitmap(f.apply(true).mapa));
        else v.setImageViewBitmap(id, f.apply(noche).mapa);
    }

    static Intent abrir(Context c, String tab) {
        return new Intent(Intent.ACTION_VIEW, Uri.parse(BuildConfig.WEB + "/?tab=" + tab), c, Inicio.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    private void toque(RemoteViews v, int id, String tab) {
        v.setOnClickPendingIntent(id, PendingIntent.getActivity(c, 0, abrir(c, tab), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
    }

    private PendingIntent actualizar() {
        return PendingIntent.getBroadcast(c, 0, new Intent(c, Reloj.class).setAction(Reloj.ACTUALIZAR), PendingIntent.FLAG_IMMUTABLE);
    }

    private void cabecera(RemoteViews v, int w, String titulo, String nota) {
        poner(v, R.id.titulo, titulo);
        if (!tipo.equals("Hoy")) {
            v.setImageViewResource(R.id.icono_cab, tipo.equals("Notas") ? R.drawable.ic_notas : tipo.equals("Faltas") ? R.drawable.ic_faltas : tipo.equals("Agenda") || tipo.equals("Mes") || tipo.equals("Tareas") ? R.drawable.ic_agenda : tipo.equals("Constancia") ? R.drawable.ic_racha : tipo.equals("Amigos") ? R.drawable.ic_amigos : R.drawable.ic_horario);
            color(v, R.id.icono_cab, "setColorFilter", m.acento[0], m.acento[1]);
        }
        long dias = (System.currentTimeMillis() - Datos.bajado(c)) / 86_400_000;
        v.setTextViewText(R.id.nota, w < 200 && !tipo.equals("Hoy") ? "" : dias > 0 && w >= 200 ? "Sin actualizar hace " + cuantos(dias, "día", "días") : nota);
        ver(v, R.id.girando, Reloj.cargando);
        ver(v, R.id.icono_refrescar, !Reloj.cargando);
        v.setOnClickPendingIntent(R.id.refrescar, actualizar());
    }

    static String num(double n) { return String.format(Locale.ROOT, "%.2f", n).replaceAll("0$", "").replace('.', ','); }
    private static String corto(double n) { return n == Math.rint(n) ? String.valueOf((long) n) : num(n); }
    private static String mayus(String s) { return Character.toUpperCase(s.charAt(0)) + s.substring(1); }
    private static String cuantos(long n, String uno, String varios) { return n + " " + (n == 1 ? uno : varios); }
    private static String mes(LocalDate f) { return MESES[f.getMonthValue() - 1].substring(0, 3); }
    private static String fecha(LocalDate f) { return LARGOS[Modelo.dia(f)].substring(0, 3) + " " + f.getDayOfMonth() + " " + mes(f); }

    private String dia(LocalDate f) {
        long n = ChronoUnit.DAYS.between(hoy, f);
        return n == 0 ? "Hoy" : n == 1 ? "Mañana" : n < 7 ? "El " + LARGOS[Modelo.dia(f)] : fecha(f);
    }

    private static String unir(String... p) {
        StringBuilder b = new StringBuilder();
        for (String s : p) if (s != null && !s.isEmpty()) b.append(b.length() > 0 ? " · " : "").append(s);
        return b.toString();
    }

    private RemoteViews aviso(int w, int h) {
        RemoteViews v = rv(R.layout.w_aviso);
        boolean con = Datos.conectado(c), chico = w < 130 || h < 100;
        ver(v, R.id.icono, h >= 130 * letra || (w < 130 && h >= 100));
        poner(v, R.id.titulo, con ? "Cargando…" : chico ? "Conectar" : "Conecta tu cuenta");
        poner(v, R.id.sub, chico ? null : con ? "Toca para actualizar." : "Toca para ver tu semestre aquí.");
        if (con) v.setOnClickPendingIntent(android.R.id.background, actualizar()); else toque(v, android.R.id.background, CONECTAR);
        return v;
    }
    static final String CONECTAR = "hoy&pwa=1&widgets=1";

    /* ───────────── Widgets ───────────── */

    /** El bloque de la materia con la cuenta regresiva en grande y una barra de cuánto va. */
    private RemoteViews clase(int w, int h) {
        Modelo.Cuando en = m.actual(ahora), sig = m.siguiente(ahora), x = en != null ? en : sig;
        boolean mini = w < 110 || (w < 190 && h < 110 * letra), fila = !mini && h < 110 * letra;
        RemoteViews v = rv(mini ? R.layout.w_mini : fila ? R.layout.w_ahora_fila : R.layout.w_ahora);
        toque(v, android.R.id.background, x == null ? "horario" : "hoy");
        pieza(v, x == null ? null : x.c.m);
        ver(v, R.id.barra, en != null);
        if (en != null) barra(v, en.c.m, Math.round(100 * en.parte(ahora)), true);
        boolean puntas = en != null && h >= 185 * letra; // las horas bajo la barra; si no caben, la de salida va arriba
        if (!mini && !fila) ver(v, R.id.puntas, puntas);
        if (mini) ver(v, R.id.anillo, false);
        if (x == null) {
            poner(v, R.id.titulo, mini ? "Sin" : "Aún no tienes clases");
            poner(v, R.id.sub, mini ? "clases" : "Toca para agregarlas");
            ver(v, R.id.cuenta, false);
            ver(v, R.id.cifra, false);
            if (!mini && !fila) ver(v, R.id.etiqueta, false);
            return v;
        }
        long faltan = ChronoUnit.MILLIS.between(LocalDateTime.now(), en != null ? x.fin() : x.ini());
        boolean corre = en != null || faltan <= 3_600_000; // corre en clase y en la hora anterior; antes basta la hora de inicio
        String hora = m.hora(x.c.ini), hasta = "hasta las " + m.hora(x.c.fin);
        ver(v, R.id.cuenta, corre);
        poner(v, R.id.cifra, corre ? null : hora);
        if (corre) correr(v, en != null ? x.fin() : x.ini());
        float largo = !corre ? (m.h12 ? 4.7f : 2.8f) : faltan > 3_600_000 ? 3.5f : 2.8f; // ancho del texto, en letras
        int grande = corre ? R.id.cuenta : R.id.cifra;
        v.setContentDescription(android.R.id.background, x.c.m.nombre + (en != null ? ", termina a las " + m.hora(x.c.fin) : ", " + dia(x.f) + " a las " + hora));
        if (w < 110 && en != null) { // el más pequeño: solo el tiempo, dentro de un círculo que se completa
            float lado = Math.min(w, h) - 10, gr = Math.max(4, lado * .08f), dentro = lado - 2 * gr;
            int t = x.c.fin - Modelo.min(ahora);
            if (t > 60) { // «1 h 38»: con segundos no se leería; por debajo de la hora sí corren
                ver(v, R.id.cuenta, false);
                poner(v, grande = R.id.cifra, t / 60 + " h" + (t % 60 > 0 ? " " + t % 60 : ""));
            }
            imagen(v, R.id.anillo, n -> new Dibujo(c, m, lado, lado, n).anillo(en.parte(ahora), gr, Dibujo.riel(en.c.m, n), en.c.m.borde));
            ver(v, R.id.anillo, true);
            ver(v, R.id.titulo, false);
            ver(v, R.id.sub, false);
            ver(v, R.id.barra, false);
            tam(v, grande, dentro * .9f / (t > 60 ? 3f : 2.8f) / letra);
            return v;
        }
        if (mini) {
            float sp = Math.min(Math.min(h * .34f, 40), (w - 10) / largo) / letra;
            tam(v, grande, sp);
            poner(v, R.id.titulo, Dibujo.abreviar(x.c.m.nombre, 13 * letra, w - 12));
            long n = ChronoUnit.DAYS.between(hoy, x.f);
            String pie = corre ? "empieza" : n == 0 ? "hoy" : n == 1 ? "mañana" : LARGOS[Modelo.dia(x.f)];
            poner(v, R.id.sub, en != null || h < 42 * letra + sp * letra * 1.2f || w - 10 < pie.length() * 7.2f * letra ? null : pie);
            return v;
        }
        poner(v, R.id.titulo, x.c.m.nombre);
        if (fila) {
            poner(v, R.id.sub, unir(en != null ? null : corre ? "Empieza pronto" : dia(x.f), x.c.salon, en != null || w >= 300 ? hasta : null));
            tam(v, grande, Math.min(28, (w * .4f) / largo) / Math.min(letra, 1.15f));
            return v;
        }
        if (en != null && !puntas) poner(v, R.id.etiqueta, w < 190 ? (m.h12 || letra > 1.1f ? "Hasta " + m.hora(x.c.fin) : mayus(hasta)) : mayus(unir(x.c.salon, hasta)));
        else poner(v, R.id.etiqueta, unir(en != null ? "Ahora" : corre ? "Empieza en" : dia(x.f), x.c.salon));
        boolean dos = h >= 150 * letra;
        tam(v, R.id.titulo, w < 190 ? 16 : h >= 200 ? 21 : 18);
        v.setInt(R.id.titulo, "setMaxLines", dos ? 2 : 1);
        tam(v, grande, Math.min(Math.min(h * .25f, 60), (w - 34) / largo) / letra);
        poner(v, R.id.sub, en != null ? null : corre ? "a las " + hora : hasta);
        poner(v, R.id.desde, hora); // la barra, con sus horas en las puntas
        poner(v, R.id.hasta, m.hora(x.c.fin));
        return v;
    }

    private void correr(RemoteViews v, LocalDateTime fin) {
        v.setChronometerCountDown(R.id.cuenta, true);
        v.setChronometer(R.id.cuenta, SystemClock.elapsedRealtime() + Math.max(0, ChronoUnit.MILLIS.between(LocalDateTime.now(), fin)), null, true);
    }

    private RemoteViews listado(int w, int h) {
        RemoteViews v = rv(tipo.equals("Hoy") ? R.layout.w_dia : R.layout.w_lista);
        String tab = tipo.equals("Agenda") ? "examenes" : tipo.toLowerCase(Locale.ROOT);
        switch (tipo) {
            case "Hoy": {
                LocalDate d = diaCon();
                if (d == null) d = hoy;
                int n = 0, fin = 0;
                for (Modelo.Clase x : m.clases) if (x.dia == Modelo.dia(d)) { n++; fin = Math.max(fin, x.fin); }
                String cl = n == 0 ? "Sin clases" : cuantos(n, "clase", "clases");
                cabecera(v, w, mayus(LARGOS[Modelo.dia(d)]), w < 200 ? cl : unir(d.equals(hoy) ? null : dia(d), cl, n > 0 && w >= 250 ? "hasta las " + m.hora(fin) : null));
                poner(v, R.id.cifra, String.valueOf(d.getDayOfMonth()));
                color(v, R.id.cifra, "setTextColor", m.acento[0], m.acento[1]);
                ver(v, R.id.refrescar, w >= 200);
                poner(v, R.id.vacio, "Nada en los próximos días.");
                break;
            }
            case "Agenda":
                cabecera(v, w, "Agenda", cuantos(m.pendientes(ahora).size(), "pendiente", "pendientes"));
                poner(v, R.id.vacio, "Nada pendiente. Todo al día.");
                break;
            case "Notas":
                cabecera(v, w, "Notas", Double.isNaN(m.promedio) ? "" : "Promedio " + num(m.promedio));
                poner(v, R.id.vacio, "Agrega tus materias para ver tus notas.");
                break;
            default:
                cabecera(v, w, "Faltas", "");
                poner(v, R.id.vacio, "Agrega tus materias para llevar tus faltas.");
        }
        v.setRemoteAdapter(R.id.lista, new Intent(c, Filas.class).setData(Uri.fromParts("filas", tipo + "/" + w, null)));
        v.setEmptyView(R.id.lista, R.id.vacio);
        // la dirección de cada fila se completa al tocarla: por eso es modificable (y va a una pantalla fija de esta app)
        v.setPendingIntentTemplate(R.id.lista, PendingIntent.getActivity(c, 1, new Intent(Intent.ACTION_VIEW, null, c, Inicio.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0) | PendingIntent.FLAG_UPDATE_CURRENT));
        toque(v, android.R.id.background, tab);
        return v;
    }

    /** Hoy si queda algo; si no, el siguiente día con algo. */
    private LocalDate diaCon() {
        for (int n = 0; n < 8; n++) if (!filasDia(hoy.plusDays(n)).isEmpty()) return hoy.plusDays(n);
        return null;
    }

    private List<Fila> filasDia(LocalDate d) {
        List<Fila> r = new ArrayList<>();
        List<Integer> en = new ArrayList<>(); // minuto de cada una, para ordenarlas
        int libre = -1; // desde cuándo no hay clase
        for (Modelo.Clase x : m.clases) {
            if (x.dia != Modelo.dia(d) || (d.equals(hoy) && x.fin <= Modelo.min(ahora))) continue;
            if (libre >= 0 && x.ini - libre >= 30) {
                Fila s = new Fila();
                int t = x.ini - libre;
                s.separa = s.raya = true;
                s.titulo = rato(t) + (t == 60 ? " libre" : " libres");
                r.add(s);
                en.add(libre);
            }
            libre = Math.max(libre, x.fin);
            Fila f = bloque(x);
            boolean ya = d.equals(hoy) && x.ini <= Modelo.min(ahora);
            if (ya) f.ahora = new Modelo.Cuando(x, d);
            f.sub = x.salon;
            r.add(f);
            en.add(x.ini);
        }
        for (Modelo.Evento e : m.pendientes(ahora)) {
            if (!e.fecha.equals(d)) continue;
            int k = 0, t = e.hora < 0 ? 24 * 60 : e.hora;
            while (k < r.size() && en.get(k) <= t) k++;
            Fila f = evento(e, 300);
            f.izq1 = e.hora < 0 ? "Sin" : m.hora(e.hora);
            f.izq2 = e.hora < 0 ? "hora" : e.fin >= 0 ? m.hora(e.fin) : null;
            f.der = null;
            f.sub = unir(e.tipo, materia(e));
            r.add(k, f);
            en.add(k, t);
        }
        return r;
    }

    private Fila bloque(Modelo.Clase x) {
        Fila f = new Fila();
        f.m = x.m; f.bloque = true; f.titulo = x.m.nombre; f.izq1 = m.hora(x.ini); f.izq2 = m.hora(x.fin); f.ir = "hoy";
        return f;
    }

    private static String materia(Modelo.Evento e) { return e.m != null && !e.m.nombre.equals(e.titulo) ? e.m.nombre : null; }

    private Fila evento(Modelo.Evento e, int w) {
        Fila f = new Fila();
        long n = ChronoUnit.DAYS.between(hoy, e.fecha);
        String falta = n < 0 ? "Atrasada" : n == 0 ? "Hoy" : n == 1 ? "Mañana" : w < 280 ? fecha(e.fecha) : n + " días";
        f.m = e.m; f.titulo = e.titulo;
        if (w >= 210) { f.izq1 = String.valueOf(e.fecha.getDayOfMonth()); f.izq2 = mes(e.fecha); } else f.lineas = 2;
        f.ir = e.id.isEmpty() ? "amigos" : "examenes&ver=" + Uri.encode(e.id);
        f.sub = unir(w < 210 || (w < 280 && n <= 1) ? falta : null, w < 210 ? null : e.tipo, w < 210 ? null : materia(e), e.hora >= 0 ? m.hora(e.hora) : null);
        if (w >= 280) { f.der = falta; f.tono = n < 0 ? R.color.mal : n <= 1 ? R.color.cuidado : 0; }
        return f;
    }

    List<Fila> filas(int w) {
        List<Fila> r = new ArrayList<>();
        if (m == null) return r;
        switch (tipo) {
            case "Hoy": {
                LocalDate d = diaCon();
                if (d == null) return r;
                r = filasDia(d);
                for (int n = 1; n < 7; n++) { // y lo que sigue, en otro día
                    List<Fila> l = filasDia(d.plusDays(n));
                    if (l.isEmpty()) continue;
                    Fila s = new Fila();
                    s.separa = true;
                    s.titulo = unir(dia(d.plusDays(n)), d.plusDays(n).isBefore(hoy.plusDays(7)) ? fecha(d.plusDays(n)).substring(4) : null);
                    r.add(s);
                    r.addAll(l);
                    break;
                }
                for (Fila f : r) { if (w < 210) f.lineas = 2; if (f.ahora != null) enCurso(f, f.ahora, w); }
                return r;
            }
            case "Agenda":
                for (Modelo.Evento e : m.pendientes(ahora)) r.add(evento(e, w));
                return r;
            case "Notas":
                for (Modelo.Nota n : m.notas) {
                    Fila f = new Fila();
                    f.m = n.m; f.titulo = n.m.nombre; f.der = n.vacia ? "–" : num(n.acumulado); f.ir = "notas&ver=" + Uri.encode(n.id);
                    f.sub = n.vacia ? "Aún sin notas" : n.estado.equals("open") ? "Necesitas " + num(Math.ceil(n.falta * 100 - 1e-6) / 100) + " en el " + corto(100 - n.cubierto) + " % que falta"
                        : n.estado.equals("secured") || n.estado.equals("done") ? "Meta de " + num(n.meta) + " asegurada" : "Ya no alcanza la meta de " + num(n.meta);
                    f.tono = n.estado.equals("out") || n.estado.equals("lost") ? R.color.mal : 0;
                    f.barra = (int) Math.round(Math.min(5, n.acumulado) * 20);
                    if (w < 210) { f.sub = null; f.lineas = 2; }
                    r.add(f);
                }
                return r;
            default:
                // primero las que necesitan atención
                for (String e : new String[]{"perdida", "riesgo", "bien", "sin"}) for (Modelo.Falta x : m.faltas) {
                    if (!x.estado.equals(e)) continue;
                    Fila f = new Fila();
                    double q = x.max - x.usadas;
                    String u = x.horas ? " h" : "";
                    f.m = x.m; f.titulo = x.m.nombre; f.ir = "faltas&ver=" + Uri.encode(x.id);
                    f.der = corto(x.usadas) + (x.max < 0 ? "" : "/" + corto(x.max)) + u;
                    f.sub = x.max < 0 ? (x.usadas == 0 ? "Sin faltas" : "Sin máximo definido") : q < 0 ? "Pasaste el máximo" : q == 0 ? "No te queda ninguna" : (q == 1 ? "Te queda " : "Te quedan ") + corto(q) + u;
                    f.tono = e.equals("perdida") ? R.color.mal : e.equals("riesgo") ? R.color.cuidado : 0;
                    if (x.max > 0) f.barra = (int) Math.min(100, Math.round(x.usadas * 100 / x.max));
                    if (w < 210) { f.sub = null; f.lineas = 2; }
                    r.add(f);
                }
                return r;
        }
    }

    RemoteViews fila(Fila f, boolean enLista) {
        if (f.separa) {
            RemoteViews s = rv(R.layout.separador);
            poner(s, R.id.titulo, f.titulo);
            ver(s, R.id.raya1, f.raya);
            ver(s, R.id.raya2, f.raya);
            if (!f.raya) tono(s, R.id.titulo, R.color.tinta);
            return s;
        }
        RemoteViews v = rv(R.layout.fila);
        pieza(v, f.bloque ? f.m : null);
        if (f.ahora != null) v.setViewPadding(R.id.contenido, dp(10), dp(10), dp(12), dp(11)); // con más aire
        ver(v, R.id.hoja, !f.bloque);
        if (!f.bloque) { // sin caja: la fecha (o la hora) va en una hojita del color de la materia
            v.setViewPadding(R.id.contenido, dp(2), 0, dp(4), 0);
            v.setViewPadding(R.id.izq_textos, dp(6), dp(5), dp(6), dp(5));
            color(v, R.id.hoja, "setColorFilter", f.m == null ? 0xFFEDEDED : Dibujo.bloque(f.m, false), f.m == null ? 0xFF242424 : Dibujo.bloque(f.m, true));
        }
        ver(v, R.id.izq, f.izq1 != null);
        poner(v, R.id.izq1, f.izq1);
        poner(v, R.id.izq2, f.izq2);
        if (f.izq1 != null && f.izq1.endsWith("M")) tam(v, R.id.izq1, 13); // 12 horas: «10:00 AM»
        ver(v, R.id.punto, !f.bloque && f.m != null && f.izq1 == null);
        if (f.m != null) color(v, R.id.punto, "setColorFilter", f.m.borde, f.m.borde);
        poner(v, R.id.titulo, f.titulo);
        v.setInt(R.id.titulo, "setMaxLines", f.lineas);
        poner(v, R.id.sub, f.sub);
        poner(v, R.id.der, f.der);
        if (f.tono != 0) tono(v, R.id.der, f.tono);
        ver(v, R.id.barra, f.barra >= 0);
        if (f.barra >= 0) barra(v, f.m, f.barra, f.bloque);
        if (enLista) v.setOnClickFillInIntent(R.id.fila, new Intent().setData(Uri.parse(BuildConfig.WEB + "/?tab=" + f.ir))); else toque(v, R.id.fila, f.ir);
        return v;
    }

    private interface Pintor { Function<Boolean, Dibujo> en(float w, float h); }

    private RemoteViews dibujo(int w, int h, String titulo, String nota, String tab, String desc, Pintor p) {
        RemoteViews v = rv(R.layout.w_dibujo);
        cabecera(v, w, titulo, nota);
        imagen(v, R.id.dibujo, p.en(Math.max(60, w - 20), Math.max(60, h - 52)));
        v.setContentDescription(R.id.dibujo, desc);
        toque(v, android.R.id.background, tab);
        return v;
    }

    private boolean chico(int w, int h) { return w < 110 || h < 100 * letra; }

    private RemoteViews cifra(int w, int h, Modelo.Materia mat, String titulo, String cifra, String sub, String tab) {
        RemoteViews v = rv(R.layout.w_cifra);
        boolean chico = chico(w, h);
        pieza(v, mat);
        if (chico) v.setViewPadding(R.id.caja, dp(w < 110 ? 4 : 10), dp(4), dp(w < 110 ? 4 : 10), dp(4));
        v.setInt(R.id.textos, "setGravity", w < 110 ? Gravity.CENTER_HORIZONTAL : Gravity.START);
        poner(v, R.id.titulo, h < 84 * letra ? null : titulo);
        poner(v, R.id.cifra, cifra);
        tam(v, R.id.cifra, chico ? 24 : h >= 150 ? 50 : 36);
        poner(v, R.id.sub, sub);
        v.setInt(R.id.sub, "setMaxLines", (int) Math.max(1, Math.min(3, (h - 28 - (h >= 150 ? 81 : 64) * letra) / (16 * letra))));
        ver(v, R.id.dibujo, false);
        toque(v, android.R.id.background, tab);
        return v;
    }

    private RemoteViews cuenta(int w, int h) {
        Modelo.Evento e = m.proximo(ahora);
        boolean chico = chico(w, h), angosto = w < 110;
        if (e == null) return cifra(w, h, null, "Agenda", angosto ? "0" : "Al día", angosto ? "pendientes" : "No tienes exámenes ni entregas.", "examenes");
        long n = ChronoUnit.DAYS.between(hoy, e.fecha);
        String dias = n == 0 ? null : n == 1 ? "día" : "días";
        String cifra = n == 0 ? "Hoy" : n == 1 && !chico ? "Mañana" : String.valueOf(n);
        String sub = angosto ? (dias == null ? (h < 84 * letra ? e.tipo : null) : dias) : chico ? unir(dias, e.titulo) : (h < 130 * letra ? e.titulo + " · " : e.titulo + "\n") + (fecha(e.fecha) + (e.hora >= 0 ? ", " + m.hora(e.hora) : ""));
        RemoteViews v = cifra(w, h, e.m, n > 1 && !chico ? "Días para " + e.tipo.toLowerCase(Locale.ROOT) : e.tipo, cifra, sub, "examenes&ver=" + Uri.encode(e.id));
        if (n == 1 && !chico) tam(v, R.id.cifra, w < 200 ? 26 : 34);
        if (n <= 1 && e.m == null) tono(v, R.id.cifra, R.color.cuidado);
        v.setContentDescription(android.R.id.background, e.titulo + ", " + (n == 0 ? "hoy" : "en " + cuantos(n, "día", "días")));
        return v;
    }

    private RemoteViews promedio(int w, int h) {
        int con = 0;
        for (Modelo.Nota n : m.notas) if (!n.vacia) con++;
        String sub = w < 110 ? (h < 84 * letra ? "promedio" : null) : Double.isNaN(m.promedio) ? "Aún sin notas"
            : (Double.isNaN(m.calificado) ? "" : "De lo calificado: " + num(m.calificado)) + (h >= 150 ? "\nen " + cuantos(con, "materia", "materias") : "");
        RemoteViews v = cifra(w, h, null, "Promedio", Double.isNaN(m.promedio) ? "–" : num(m.promedio), sub, "notas");
        if (w >= 250 && h >= 100 && !m.notas.isEmpty()) {
            float a = w * .52f;
            ver(v, R.id.dibujo, true);
            imagen(v, R.id.dibujo, n -> new Dibujo(c, m, a, h - 24, n).notas(m.notas));
        }
        return v;
    }

    private RemoteViews enfoque(int w, int h) {
        int[] d = m.semana(hoy);
        int min = d[6], racha = m.racha(hoy), meta = m.metaEstudio;
        String r = racha > 0 ? "Racha de " + cuantos(racha, "día", "días") : "Sin racha todavía";
        if (h < 92 || w < 92) {
            RemoteViews v = cifra(w, h, null, "Estudio", min + (w < 110 ? "" : " min"), w < 110 ? "min hoy" : r, "enfoque");
            color(v, R.id.cifra, "setTextColor", m.acento[0], m.acento[1]);
            return v;
        }
        RemoteViews v = rv(R.layout.w_enfoque);
        boolean ancho = w >= 230;
        float lado = Math.min(h - 24, ancho ? Math.min(w * .42f, 170) : w - 24);
        imagen(v, R.id.dibujo, n -> new Dibujo(c, m, lado, lado, n).anillo(meta > 0 ? (float) min / meta : 0));
        poner(v, R.id.cifra, String.valueOf(min));
        tam(v, R.id.cifra, lado >= 120 ? 32 : 22);
        poner(v, R.id.meta, lado >= 84 * letra ? "de " + meta + " min" : "min");
        tam(v, R.id.meta, lado < 100 ? 11 : 13);
        v.setContentDescription(R.id.anillo, min + " de " + meta + " minutos de estudio hoy");
        ver(v, R.id.textos, ancho);
        toque(v, android.R.id.background, "enfoque");
        if (!ancho) return v;
        poner(v, R.id.titulo, min >= meta ? "Meta cumplida" : "Estudio de hoy");
        poner(v, R.id.sub, r);
        boolean boton = h >= 120 * letra, semana = h >= 176 * letra;
        ver(v, R.id.semana, semana);
        if (semana) {
            float a = Math.min(200, w - lado - 38), al = Math.min(90, h - 24 - 44 * letra - 56);
            imagen(v, R.id.semana, n -> new Dibujo(c, m, a, al, n).dias(d, meta, hoy));
            int t = 0;
            for (int x : d) t += x;
            v.setContentDescription(R.id.semana, t + " minutos en los últimos siete días");
        }
        ver(v, R.id.estudiar, boton);
        color(v, R.id.boton, "setColorFilter", m.acento[0], m.acento[1]);
        toque(v, R.id.estudiar, "enfoque");
        return v;
    }

    /** Los colores del logo, uno por sección. */
    private static final Modelo.Materia[] COLORES = {tinte(0xFFA8CAF0, 0xFF5490D7), tinte(0xFFFBEAB4, 0xFFDFB236), tinte(0xFFB8DCA5, 0xFF74B258), tinte(0xFFF7A79F, 0xFFE36659), tinte(0xFFD9C8F5, 0xFFA583E0)};
    private static Modelo.Materia tinte(int fondo, int borde) { Modelo.Materia x = new Modelo.Materia(); x.fondo = fondo; x.borde = borde; return x; }

    private RemoteViews accesos(int w, int h) {
        boolean mas = tipo.equals("Agregar");
        int[] iconos = mas ? new int[]{R.drawable.ic_agenda, R.drawable.ic_notas, R.drawable.ic_faltas, R.drawable.ic_horario} : new int[]{R.drawable.ic_horario, R.drawable.ic_agenda, R.drawable.ic_notas, R.drawable.ic_faltas, R.drawable.ic_enfoque};
        int[] textos = mas ? new int[]{R.string.mas_tarea, R.string.mas_nota, R.string.mas_falta, R.string.mas_clase} : new int[]{R.string.horario, R.string.agenda, R.string.notas, R.string.faltas, R.string.enfoque};
        String[] ir = mas ? new String[]{"examenes&nuevo=tarea", "notas&nuevo=1", "faltas&nuevo=1", "horario&nuevo=1"} : new String[]{"horario", "examenes", "notas", "faltas", "enfoque"};
        int[] tinte = mas ? new int[]{1, 2, 3, 0} : new int[]{0, 1, 2, 3, 4}; // cada sección conserva su color
        RemoteViews v = rv(R.layout.w_caja);
        v.removeAllViews(android.R.id.background);
        boolean con = h >= 62 * letra && w >= 80 * letra; // sin espacio para el nombre, solo el icono
        int caben = Math.max(1, (int) ((w - 16) / (con ? 60 * letra : 48))), filas = Math.max(1, (h - 16) / 58), n = Math.min(ir.length, caben * filas);
        int cols = (int) Math.ceil(n / (double) Math.min(filas, n));
        for (int i = 0; i < n; i += cols) {
            RemoteViews f = rv(R.layout.accesos_fila);
            f.removeAllViews(R.id.caja);
            for (int k = i; k < Math.min(n, i + cols); k++) {
                RemoteViews a = rv(R.layout.acceso);
                a.setImageViewResource(R.id.icono, iconos[k]);
                a.setTextViewText(R.id.titulo, c.getText(textos[k]));
                ver(a, R.id.titulo, con);
                a.setContentDescription(R.id.acceso, (mas ? "Agregar " : "") + c.getText(textos[k]));
                pieza(a, COLORES[tinte[k]]);
                ver(a, R.id.mas, mas);
                toque(a, R.id.acceso, ir[k]);
                f.addView(R.id.caja, a);
            }
            v.addView(android.R.id.background, f);
        }
        return v;
    }

    /** Tareas por hacer: el círculo la marca como hecha (y otro toque lo deshace); el texto la abre. */
    private RemoteViews tareas(int w, int h) {
        RemoteViews v = rv(R.layout.w_tareas);
        List<Modelo.Evento> l = m.tareas();
        int faltan = 0;
        for (Modelo.Evento e : l) if (!m.hechas.contains(e.id)) faltan++;
        cabecera(v, w, "Tareas", l.isEmpty() ? "" : faltan == 0 ? "Todo listo" : cuantos(faltan, "pendiente", "pendientes"));
        ver(v, R.id.refrescar, w >= 200);
        toque(v, R.id.nueva, "examenes&nuevo=tarea");
        toque(v, android.R.id.background, "examenes");
        v.removeAllViews(R.id.caja);
        poner(v, R.id.vacio, l.isEmpty() ? "Sin tareas pendientes" : null);
        float alto = Math.max(48, 12 + 38 * letra); // de una fila
        int caben = Math.max(1, (int) ((h - 48) / alto));
        if (l.size() > caben && caben > 1) caben = (int) Math.max(1, (h - 48 - 22 * letra) / alto); // sitio para «y 3 más»
        for (int i = 0; i < Math.min(caben, l.size()); i++) {
            Modelo.Evento e = l.get(i);
            boolean ya = m.hechas.contains(e.id);
            long n = ChronoUnit.DAYS.between(hoy, e.fecha);
            RemoteViews f = rv(R.layout.tarea);
            f.setImageViewResource(R.id.circulo, ya ? R.drawable.ic_hecha : R.drawable.ic_circulo);
            color(f, R.id.circulo, "setColorFilter", e.m == null ? m.acento[0] : e.m.borde, e.m == null ? m.acento[1] : e.m.borde);
            poner(f, R.id.titulo, e.titulo);
            f.setInt(R.id.titulo, "setPaintFlags", Paint.ANTI_ALIAS_FLAG | (ya ? Paint.STRIKE_THRU_TEXT_FLAG : 0));
            if (ya) tono(f, R.id.titulo, R.color.suave);
            poner(f, R.id.sub, ya ? "Hecha" : unir(n < 0 ? "Atrasada" : dia(e.fecha), e.hora >= 0 && w >= 200 ? m.hora(e.hora) : null, w < 250 ? null : materia(e)));
            if (!ya && n <= 1) tono(f, R.id.sub, n < 0 ? R.color.mal : R.color.cuidado);
            f.setContentDescription(R.id.marcar, (ya ? "Volver a dejar pendiente: " : "Marcar como hecha: ") + e.titulo);
            f.setOnClickPendingIntent(R.id.marcar, PendingIntent.getBroadcast(c, 0, new Intent(c, Reloj.class).setAction(Reloj.MARCAR).setData(Uri.fromParts("tarea", e.id, null)), PendingIntent.FLAG_IMMUTABLE));
            toque(f, R.id.abrir, "examenes&ver=" + Uri.encode(e.id));
            v.addView(R.id.caja, f);
        }
        poner(v, R.id.mas, l.size() > caben && caben > 1 ? "y " + (l.size() - caben) + " más" : null);
        return v;
    }

    /** El día en una barra: cada clase en su sitio, los ratos libres vacíos y una marca en la hora de ahora. */
    private RemoteViews linea(int w, int h) {
        RemoteViews v = rv(R.layout.w_linea);
        Modelo.Cuando en = m.actual(ahora), x = en != null ? en : m.siguiente(ahora);
        LocalDate d = x == null ? hoy : x.f;
        boolean es = d.equals(hoy);
        toque(v, android.R.id.background, "horario");
        String cuando = x == null ? "Toca para agregarlas" : en != null ? "Hasta las " + m.hora(x.c.fin) : dia(x.f) + " a las " + m.hora(x.c.ini);
        poner(v, R.id.titulo, x == null ? "Aún no tienes clases" : x.c.m.nombre);
        boolean dos = h >= 92 * letra, horas = h >= 84 * letra;
        poner(v, R.id.sub, dos ? (x == null || w < 220 ? cuando : unir(cuando, x.c.salon)) : null);
        float a = w - 28, al = h - 22 - (dos ? 39 : 19) * letra - 6;
        imagen(v, R.id.dibujo, n -> new Dibujo(c, m, a, Math.max(14, al), n).linea(m, d, es ? Modelo.min(ahora) : -1, horas));
        int n = 0;
        for (Modelo.Clase k : m.clases) if (k.dia == Modelo.dia(d)) n++;
        v.setContentDescription(android.R.id.background, x == null ? "Aún no tienes clases" : x.c.m.nombre + ", " + cuando + ". " + cuantos(n, "clase", "clases") + " ese día");
        return v;
    }

    /** Los próximos parciales, cada uno en su cuadro con los días que faltan. */
    private RemoteViews examenes(int w, int h) {
        List<Modelo.Evento> l = m.examenes(ahora);
        if (l.isEmpty()) return cifra(w, h, null, "Exámenes", w < 110 ? "0" : "Al día", w < 110 ? "exámenes" : "No tienes exámenes a la vista.", "examenes");
        RemoteViews v = rv(R.layout.w_caja);
        v.removeAllViews(android.R.id.background);
        int cols = Math.max(1, Math.min(4, (int) ((w - 12) / (78 * Math.min(letra, 1.2f))))), filas = Math.max(1, (int) ((h - 12) / (98 * letra)));
        int n = Math.min(l.size(), cols * filas), usa = (n + cols - 1) / cols;
        while (usa < filas && usa < n && w / (float) ((n + usa - 1) / usa) < h / (float) usa * .8f) usa++; // ni columnas flacas…
        cols = (n + usa - 1) / usa; // …ni filas disparejas: 3 y 2, no 4 y 1
        boolean bajo = h < 88 * letra;
        for (int i = 0; i < n; i += cols) {
            RemoteViews f = rv(R.layout.accesos_fila);
            f.removeAllViews(R.id.caja);
            for (int k = i; k < Math.min(n, i + cols); k++) {
                Modelo.Evento e = l.get(k);
                long q = ChronoUnit.DAYS.between(hoy, e.fecha);
                RemoteViews a = rv(R.layout.examen);
                pieza(a, e.m != null ? e.m : COLORES[0]);
                poner(a, R.id.cifra, q == 0 ? "Hoy" : String.valueOf(q));
                tam(a, R.id.cifra, q == 0 ? 22 : 30);
                poner(a, R.id.dias, q == 0 ? (e.hora >= 0 ? m.hora(e.hora) : null) : q == 1 ? "día" : "días");
                poner(a, R.id.titulo, bajo ? null : e.titulo);
                a.setContentDescription(R.id.examen, e.titulo + ", " + (q == 0 ? "hoy" : "en " + cuantos(q, "día", "días")));
                toque(a, R.id.examen, "examenes&ver=" + Uri.encode(e.id));
                f.addView(R.id.caja, a);
            }
            v.addView(android.R.id.background, f);
        }
        return v;
    }

    /** Un cuadrito por día, más fuerte cuanto más estudiaste: se ve la costumbre. */
    private RemoteViews constancia(int w, int h) {
        int racha = m.racha(hoy), s = 0;
        for (int x : m.semana(hoy)) s += x;
        String titulo = racha > 0 ? (w < 200 ? "" : "Racha de ") + cuantos(racha, "día", "días") : "Estudio", t = s < 60 ? s + " min" : corto(Math.round(s / 6.0) / 10.0) + " h";
        return dibujo(w, h, titulo, w < 250 ? "" : t + " en 7 días", "enfoque", "Tus días de estudio. " + titulo, (a, b) -> n -> new Dibujo(c, m, a, b, n).constancia(m, hoy));
    }

    /**
     * Tú y tus amigos, uno por fila con su día en una barra y la misma escala de horas: quién está libre y cuándo coinciden.
     * Angosto, como Amigos en el celular; ancho, como el día de todos en el PC, con el nombre de cada clase.
     */
    private RemoteViews amigos(int w, int h) {
        RemoteViews v = rv(R.layout.w_amigos);
        toque(v, android.R.id.background, "amigos");
        v.removeAllViews(R.id.caja);
        List<Modelo.Amigo> l = m.amigos;
        if (l == null) { // copia de antes de este widget
            cabecera(v, w, "Amigos", "");
            ver(v, R.id.eje, false);
            poner(v, R.id.vacio, "Toca para traer el día de tus amigos.");
            v.setOnClickPendingIntent(android.R.id.background, actualizar());
            return v;
        }
        // hoy si a alguien le queda algo; si no, el próximo día con clases (como la web)
        int n = 0;
        for (; n < 7; n++) {
            LocalDate f = hoy.plusDays(n);
            boolean hay = false;
            for (Modelo.Amigo a : l) for (Modelo.Rato x : m.ocupado(a, f)) hay |= n > 0 || x.fin > Modelo.min(ahora);
            if (hay) break;
        }
        LocalDate d = hoy.plusDays(n == 7 ? 0 : n);
        boolean es = d.equals(hoy), ancho = w >= 320;
        int min = es ? Modelo.min(ahora) : -1, ini = 7 * 60, fin = 20 * 60, libres = 0, conHorario = 0;
        for (Modelo.Amigo a : l) for (Modelo.Rato x : m.ocupado(a, d)) { ini = Math.min(ini, x.ini); fin = Math.max(fin, x.fin); }
        ini = ini / 60 * 60; fin = (fin + 59) / 60 * 60;
        for (Modelo.Amigo a : l) {
            if (a.yo || a.clases.isEmpty()) continue;
            conHorario++;
            if (!Modelo.estado(a, ahora).ocupado) libres++;
        }
        String titulo = es ? "Hoy" : d.equals(hoy.plusDays(1)) ? "Mañana" : mayus(LARGOS[Modelo.dia(d)]);
        cabecera(v, w, titulo, !es ? fecha(d) : conHorario == 0 ? "" : libres == 0 ? "Nadie libre ahora" : libres == 1 ? "1 libre ahora" : libres + " libres ahora");
        ver(v, R.id.refrescar, w >= 200);

        // las horas van sobre la columna de las barras
        float izq = ancho ? 4 + 42 + 132 : 4 + 42, der = 4, barra = w - 18 - izq - der;
        v.setViewPadding(R.id.eje, dp(izq), 0, dp(der), 0);
        final int a0 = ini, a1 = fin;
        imagen(v, R.id.eje, k -> new Dibujo(c, m, barra, 18, k).eje(m, a0, a1, min));

        // con poco alto, filas sin el estado: que se vean al menos dos o tres personas
        float sitio = h - 12 - 36 - 18;
        boolean junto = !ancho && sitio < 3 * 56 * letra;
        float alto = (ancho ? 48 : junto ? 40 : 56) * letra;
        int caben = Math.max(1, (int) (sitio / alto));
        boolean mas = l.size() > caben && caben >= 3;
        if (mas) caben = (int) ((sitio - 20 * letra) / alto); // sitio para «y 3 más»
        for (int i = 0; i < Math.min(caben, l.size()); i++) {
            Modelo.Amigo a = l.get(i);
            RemoteViews f = rv(ancho ? R.layout.amigo_ancho : R.layout.amigo);
            android.graphics.Bitmap foto = Datos.cara(c, a);
            imagen(f, R.id.cara, k -> new Dibujo(c, m, 32, 32, k).cara(foto, a.color, a.nombre));
            poner(f, R.id.titulo, w >= 250 ? a.nombre : a.nombre.trim().split("\\s+")[0]); // angosto: el primer nombre
            String[] st = estado(a, d, w);
            poner(f, R.id.sub, junto ? null : st[0]);
            if (junto) f.setInt(R.id.fila, "setMinimumHeight", dp(40));
            if (st[1] != null) tono(f, R.id.sub, R.color.bien);
            List<Modelo.Rato> r = m.ocupado(a, d);
            imagen(f, R.id.barra, k -> new Dibujo(c, m, barra, ancho ? 30 : 8, k).barra(r, a.color, a0, a1, min));
            f.setContentDescription(R.id.fila, a.nombre + ", " + st[0]);
            toque(f, R.id.fila, a.yo ? "amigos" : "amigos&con=" + Uri.encode(a.id));
            v.addView(R.id.caja, f);
        }
        poner(v, R.id.mas, mas ? "y " + (l.size() - caben) + " más" : null);
        poner(v, R.id.vacio, l.size() == 1 ? "Agrega a un amigo y verás su día junto al tuyo." : null);
        return v;
    }

    /** Cómo está alguien, en pocas palabras: hoy, según la hora; otro día, de qué hora a qué hora. [1] no es null si está libre. */
    private String[] estado(Modelo.Amigo a, LocalDate d, int w) {
        boolean largo = w >= 220 && w < 320; // en el ancho la columna del nombre es angosta
        String las = largo ? " hasta las " : " hasta ";
        if (a.clases.isEmpty()) return new String[]{"Sin horario", null};
        if (!d.equals(hoy)) {
            int i = 24 * 60, f = 0;
            for (Modelo.Rato x : a.clases) if (x.dia == Modelo.dia(d)) { i = Math.min(i, x.ini); f = Math.max(f, x.fin); }
            return new String[]{f == 0 ? "Sin clases" : m.horaCorta(i) + " – " + m.horaCorta(f), null};
        }
        Modelo.Estado e = Modelo.estado(a, ahora);
        if (e.sinClases) return new String[]{"Sin clases hoy", ""};
        if (e.ocupado) return new String[]{"En clase" + las + (largo ? m.hora(e.hasta) : m.horaCorta(e.hasta)), null};
        return new String[]{e.hasta >= 0 ? "Libre" + las + (largo ? m.hora(e.hasta) : m.horaCorta(e.hasta)) : "Libre por hoy", ""};
    }

    private RemoteViews resumen(int w, int h) {
        RemoteViews v = rv(R.layout.w_resumen);
        cabecera(v, w, mayus(LARGOS[Modelo.dia(hoy)]) + " " + hoy.getDayOfMonth(), m.semestre);
        toque(v, android.R.id.background, "hoy");
        for (int id : new int[]{R.id.clase, R.id.datos, R.id.agenda}) v.removeAllViews(id);
        Modelo.Cuando en = m.actual(ahora), x = en != null ? en : m.siguiente(ahora);
        Fila f = new Fila();
        if (x == null) { f.titulo = "Agrega tus clases"; f.ir = "horario"; }
        else { f = bloque(x.c); f.sub = unir(dia(x.f), x.c.salon); if (en != null) enCurso(f, en, w); }
        v.addView(R.id.clase, fila(f, false));
        int riesgo = 0, mal = 0;
        for (Modelo.Falta a : m.faltas) { if (a.estado.equals("riesgo")) riesgo++; if (a.estado.equals("perdida")) mal++; }
        dato(v, Double.isNaN(m.promedio) ? "–" : num(m.promedio), "Promedio", "notas", 0);
        dato(v, mal > 0 ? cuantos(mal, "perdida", "perdidas") : riesgo > 0 ? riesgo + (letra > 1.1 ? "" : " en riesgo") : "En orden", riesgo > 0 && mal == 0 && letra > 1.1 ? "En riesgo" : "Faltas", "faltas", mal > 0 ? R.color.mal : riesgo > 0 ? R.color.cuidado : 0);
        if (w >= 300) dato(v, m.semana(hoy)[6] + "/" + m.metaEstudio, "Estudio", "enfoque", 0);
        float fil = 55 + (letra - 1) * 34; // alto de una fila
        List<Modelo.Evento> p = m.pendientes(ahora);
        for (int i = 0; i < Math.min((int) ((h - 10 - 36 - fil - 9 - 62) / fil), p.size()); i++) v.addView(R.id.agenda, fila(evento(p.get(i), w), false));
        return v;
    }

    private void dato(RemoteViews v, String cifra, String titulo, String tab, int tono) {
        RemoteViews d = rv(R.layout.dato);
        poner(d, R.id.cifra, cifra);
        poner(d, R.id.titulo, titulo);
        if (tono != 0) tono(d, R.id.cifra, tono);
        if (cifra.length() > 5) tam(d, R.id.cifra, 15);
        toque(d, R.id.dato, tab);
        v.addView(R.id.datos, d);
    }
}
