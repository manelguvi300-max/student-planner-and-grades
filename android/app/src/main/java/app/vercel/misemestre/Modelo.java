package app.vercel.misemestre;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Lo que envía /api/widget/datos (lib/widget-datos.ts) y las cuentas que dependen de la hora: así los widgets siguen bien sin internet. */
final class Modelo {
    static final class Materia { String nombre; int fondo, borde; }
    static final class Clase { int dia, ini, fin; Materia m; String salon; }
    static final class Evento { String id, titulo, tipo; Materia m; LocalDate fecha; int hora = -1, fin = -1; boolean solo, tarea; }
    static final class Nota { String id, estado; Materia m; boolean vacia; double acumulado, cubierto, meta, falta; }
    static final class Falta { String id, estado; Materia m; double usadas, max; boolean horas; }
    /** Tú o un amigo: su color (el de la web), su foto y sus clases. */
    static final class Amigo { String id, nombre, foto; Materia color; boolean yo; final List<Rato> clases = new ArrayList<>(); }
    /** Un rato ocupado: una clase (con `dia`) o un plan con amigos (con `fecha` y quiénes van). */
    static final class Rato { int dia, ini, fin; String nombre; boolean plan; LocalDate fecha; List<String> van; }
    /** Qué está haciendo alguien a una hora: `hasta` es -1 si no hay nada más ese día. */
    static final class Estado { boolean ocupado, sinClases, sinHorario; int hasta = -1; }
    /** Una clase en un día concreto. */
    static final class Cuando {
        final Clase c; final LocalDate f;
        Cuando(Clase c, LocalDate f) { this.c = c; this.f = f; }
        LocalDateTime ini() { return f.atStartOfDay().plusMinutes(c.ini); }
        LocalDateTime fin() { return f.atStartOfDay().plusMinutes(c.fin); }
        /** Cuánto va de la clase, de 0 a 1. */
        float parte(LocalDateTime t) { return f.equals(t.toLocalDate()) ? Math.max(0, Math.min(1, (min(t) - c.ini) / (float) Math.max(1, c.fin - c.ini))) : 0; }
    }

    final String nombre, semestre, semestreId;
    final boolean h12;
    final int[] acento = {0xFF4B53C2, 0xFF98A7FA}; // claro, oscuro
    final List<Clase> clases = new ArrayList<>();
    final List<Nota> notas = new ArrayList<>();
    final List<Falta> faltas = new ArrayList<>();
    final double promedio, calificado; // NaN: aún sin notas
    final int metaEstudio;
    /** null si la copia es de antes de este widget o Amigos no cargó. Tú vas primero. */
    final List<Amigo> amigos;
    private final List<Rato> planes = new ArrayList<>();
    private final List<Evento> agenda = new ArrayList<>();
    private final LocalDate fecha;
    private final int[] dias = new int[7];
    /** Minutos de estudio de cada día; el último es el de `fecha`. Vacío si la copia es de antes de este widget. */
    private final int[] mapa;
    /** Lo que marcaste como hecho desde el widget Tareas y la copia todavía trae (Datos.marcar). */
    Set<String> hechas = Set.of();
    private final int racha;

    Modelo(String texto) throws JSONException {
        JSONObject j = new JSONObject(texto);
        fecha = LocalDate.parse(j.getString("fecha"));
        nombre = j.optString("nombre");
        semestre = j.optString("semestre");
        semestreId = j.optString("sid");
        h12 = j.optBoolean("h12");
        JSONArray a = j.optJSONArray("acento");
        for (int i = 0; i < 2 && a != null; i++) acento[i] = color(a.optString(i), acento[i]);
        Map<String, Materia> materias = new HashMap<>();
        for (JSONObject o : lista(j, "materias")) {
            Materia m = new Materia();
            m.nombre = o.getString("n");
            m.fondo = color(o.optString("bg"), 0xFFE5E5E5);
            m.borde = color(o.optString("b"), 0xFF999999);
            materias.put(o.getString("id"), m);
        }
        for (JSONObject o : lista(j, "clases")) {
            Clase c = new Clase();
            c.dia = o.getInt("d"); c.ini = o.getInt("i"); c.fin = o.getInt("f"); c.salon = o.optString("s"); c.m = materias.get(o.getString("m"));
            if (c.m != null) clases.add(c);
        }
        for (JSONObject o : lista(j, "agenda")) {
            Evento e = new Evento();
            e.id = o.optString("id"); e.titulo = o.getString("t"); e.tipo = o.optString("k"); e.m = materias.get(o.optString("m"));
            e.fecha = LocalDate.parse(o.getString("f")); e.solo = o.optBoolean("auto"); e.tarea = o.optBoolean("tarea"); e.fin = o.optInt("fin", -1);
            String h = o.optString("h");
            if (h.length() >= 5) e.hora = Integer.parseInt(h.substring(0, 2)) * 60 + Integer.parseInt(h.substring(3, 5));
            agenda.add(e);
        }
        for (JSONObject o : lista(j, "notas")) {
            Nota n = new Nota();
            n.id = o.getString("m"); n.m = materias.get(n.id); n.estado = o.getString("e"); n.vacia = n.estado.equals("vacia");
            n.meta = o.optDouble("meta", 3); n.acumulado = o.optDouble("a", 0); n.cubierto = o.optDouble("c", 0); n.falta = o.optDouble("x", 0);
            if (n.m != null) notas.add(n);
        }
        for (JSONObject o : lista(j, "faltas")) {
            Falta x = new Falta();
            x.id = o.getString("m"); x.m = materias.get(x.id); x.usadas = o.optDouble("u", 0); x.max = o.optDouble("max", -1); x.horas = o.optBoolean("hs"); x.estado = o.optString("e");
            if (x.m != null) faltas.add(x);
        }
        JSONObject g = j.optJSONObject("amigos");
        amigos = g == null ? null : new ArrayList<>();
        for (JSONObject o : g == null ? List.<JSONObject>of() : lista(g, "gente")) {
            Amigo x = new Amigo();
            x.id = o.getString("id"); x.nombre = o.getString("n"); x.foto = o.optString("img", null); x.yo = amigos.isEmpty();
            x.color = new Materia(); x.color.nombre = x.nombre; x.color.fondo = color(o.optString("bg"), 0xFFE5E5E5); x.color.borde = color(o.optString("b"), 0xFF999999);
            JSONArray c = o.optJSONArray("c");
            for (int i = 0; c != null && i < c.length(); i++) {
                JSONArray q = c.getJSONArray(i);
                Rato r = new Rato();
                r.dia = q.getInt(0); r.ini = q.getInt(1); r.fin = q.getInt(2); r.nombre = q.optString(3);
                x.clases.add(r);
            }
            amigos.add(x);
        }
        for (JSONObject o : g == null ? List.<JSONObject>of() : lista(g, "planes")) {
            Rato r = new Rato();
            r.plan = true; r.fecha = LocalDate.parse(o.getString("f")); r.ini = o.getInt("i"); r.fin = o.getInt("fin"); r.nombre = o.optString("t"); r.van = new ArrayList<>();
            JSONArray q = o.optJSONArray("q");
            for (int i = 0; q != null && i < q.length(); i++) r.van.add(q.getString(i));
            planes.add(r);
        }
        promedio = j.optDouble("promedio");
        calificado = j.optDouble("calificado");
        JSONObject e = j.getJSONObject("estudio");
        metaEstudio = e.optInt("meta", 60);
        racha = e.optInt("racha");
        JSONArray d = e.optJSONArray("dias");
        for (int i = 0; i < 7 && d != null; i++) dias[i] = d.optInt(i);
        JSONArray q = e.optJSONArray("mapa");
        mapa = new int[q == null ? 0 : q.length()];
        for (int i = 0; i < mapa.length; i++) mapa[i] = q.optInt(i);
    }

    private static int color(String s, int si) {
        try { return (int) (0xFF000000L | Long.parseLong(s.substring(1), 16)); } catch (RuntimeException e) { return si; }
    }

    private static List<JSONObject> lista(JSONObject j, String k) {
        List<JSONObject> r = new ArrayList<>();
        JSONArray a = j.optJSONArray(k);
        for (int i = 0; a != null && i < a.length(); i++) if (a.optJSONObject(i) != null) r.add(a.optJSONObject(i));
        return r;
    }

    static int min(LocalDateTime t) { return t.getHour() * 60 + t.getMinute(); }
    static int dia(LocalDate f) { return f.getDayOfWeek().getValue() - 1; }

    /** La clase de ahora (la que termina antes, si se cruzan) o null. */
    Cuando actual(LocalDateTime t) {
        Clase r = null;
        for (Clase c : clases) if (c.dia == dia(t.toLocalDate()) && c.ini <= min(t) && c.fin > min(t) && (r == null || c.fin < r.fin)) r = c;
        return r == null ? null : new Cuando(r, t.toLocalDate());
    }

    /** La que sigue, en los próximos siete días. */
    Cuando siguiente(LocalDateTime t) {
        for (int n = 0; n <= 7; n++) {
            LocalDate f = t.toLocalDate().plusDays(n);
            for (Clase c : clases) if (c.dia == dia(f) && (n > 0 || c.ini > min(t))) return new Cuando(c, f);
        }
        return null;
    }

    private static boolean paso(Evento e, LocalDateTime t) {
        if (!e.solo) return false;
        int c = e.fecha.compareTo(t.toLocalDate());
        return c < 0 || (c == 0 && e.hora >= 0 && Math.max(e.hora, e.fin) <= min(t));
    }

    List<Evento> pendientes(LocalDateTime t) {
        List<Evento> r = new ArrayList<>();
        for (Evento e : agenda) if (!paso(e, t) && !hechas.contains(e.id)) r.add(e);
        return r;
    }

    /** Lo que hay que hacer y entregar. Lo recién marcado se queda, tachado, hasta la próxima actualización: por si fue sin querer. */
    List<Evento> tareas() {
        List<Evento> r = new ArrayList<>();
        for (Evento e : agenda) if (e.tarea) r.add(e);
        return r;
    }

    /** Lo que tiene fecha y no es una tarea ni un plan: parciales, exposiciones… */
    List<Evento> examenes(LocalDateTime t) {
        List<Evento> r = new ArrayList<>();
        for (Evento e : pendientes(t)) if (!e.tarea && !e.id.isEmpty() && !e.fecha.isBefore(t.toLocalDate())) r.add(e);
        return r;
    }

    /** Minutos estudiados ese día (0 si no hay dato). */
    int estudio(LocalDate f) {
        long i = mapa.length - 1 - ChronoUnit.DAYS.between(f, fecha);
        return i < 0 || i >= mapa.length ? 0 : mapa[(int) i];
    }

    /** El próximo con fecha por venir (lo atrasado no tiene cuenta regresiva). Los planes con amigos no entran. */
    Evento proximo(LocalDateTime t) {
        for (Evento e : pendientes(t)) if (!e.fecha.isBefore(t.toLocalDate()) && e.fin < 0) return e;
        return null;
    }

    /** Minutos de los últimos siete días, aunque los datos sean de otro día. */
    int[] semana(LocalDate hoy) {
        int d = (int) Math.max(0, Math.min(7, ChronoUnit.DAYS.between(fecha, hoy)));
        int[] r = new int[7];
        System.arraycopy(dias, d, r, 0, 7 - d);
        return r;
    }

    /** La racha se pierde si ya pasó un día entero sin estudiar. */
    int racha(LocalDate hoy) {
        long d = ChronoUnit.DAYS.between(fecha, hoy);
        return d <= 0 || (d == 1 && dias[6] > 0) ? racha : 0;
    }

    /** Lo que tiene alguien ese día, en orden: sus clases y los planes a los que va. */
    List<Rato> ocupado(Amigo a, LocalDate f) {
        List<Rato> r = new ArrayList<>();
        for (Rato x : a.clases) if (x.dia == dia(f)) r.add(x);
        for (Rato x : planes) if (x.fecha.equals(f) && x.van.contains(a.id)) r.add(x);
        r.sort((x, y) -> x.ini - y.ini);
        return r;
    }

    /** Como statusNow de lib/social.ts: solo sus clases; las seguidas (o con el descanso de siempre) cuentan como una. */
    static Estado estado(Amigo a, LocalDateTime t) {
        Estado e = new Estado();
        List<Rato> hoy = new ArrayList<>();
        for (Rato x : a.clases) if (x.dia == dia(t.toLocalDate())) hoy.add(x);
        hoy.sort((x, y) -> x.ini - y.ini);
        e.sinHorario = a.clases.isEmpty();
        e.sinClases = hoy.isEmpty();
        int ya = min(t);
        Rato cur = null;
        for (Rato x : hoy) if (x.ini <= ya && ya < x.fin) { cur = x; break; }
        if (cur == null) { for (Rato x : hoy) if (x.ini > ya) { e.hasta = x.ini; break; } return e; }
        int fin = cur.fin;
        for (Rato x : hoy) if (x.ini >= cur.ini && x.ini <= fin + 15 && x.fin > fin) fin = x.fin;
        e.ocupado = true;
        e.hasta = fin;
        return e;
    }

    /** Cuándo cambia lo que muestran los widgets: empieza o termina algo, o es otro día. En clase, cada minuto: lo que queda y cuánto se ha llenado. */
    LocalDateTime cambio(LocalDateTime t, boolean linea, boolean deAmigos) {
        LocalDate hoy = t.toLocalDate();
        List<Integer> en = new ArrayList<>();
        for (Clase c : clases) if (c.dia == dia(hoy)) { en.add(c.ini - 60); en.add(c.ini); en.add(c.fin - 60); en.add(c.fin); }
        for (Evento e : agenda) if (e.fecha.equals(hoy)) en.add(Math.max(e.hora, e.fin));
        if (deAmigos && amigos != null) for (Amigo a : amigos) for (Rato x : ocupado(a, hoy)) { en.add(x.ini); en.add(x.fin); }
        if (actual(t) != null) en.add(min(t) + 1);
        else if (linea || deAmigos) en.add(min(t) + 10); // la marca de la hora en la línea del día
        int r = 24 * 60;
        for (int x : en) if (x > min(t)) r = Math.min(r, x);
        return hoy.atStartOfDay().plusMinutes(r);
    }

    /** «7 PM» en vez de «7:00 PM»: donde hay poco espacio. */
    String horaCorta(int m) { return h12 && m % 60 == 0 ? hora(m).replace(":00", "") : hora(m); }

    String hora(int m) {
        int h = m / 60;
        String mm = (m % 60 < 10 ? ":0" : ":") + m % 60;
        return h12 ? (h % 12 == 0 ? 12 : h % 12) + mm + (h < 12 ? " AM" : " PM") : h + mm;
    }
}
