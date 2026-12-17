package app.vercel.misemestre;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.text.TextPaint;
import android.text.TextUtils;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/** Lo que no se puede armar con vistas: la semana, el mes, el anillo y las barras. Medidas en dp. */
final class Dibujo {
    static final String[] DIAS = {"Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"};
    private static final Typeface NORMAL = Typeface.create("sans-serif-medium", Typeface.NORMAL), FUERTE = Typeface.create("sans-serif-medium", Typeface.BOLD);

    final Bitmap mapa;
    private final Canvas g;
    private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final TextPaint tx = new TextPaint(Paint.ANTI_ALIAS_FLAG);
    private final float w, h, letra;
    private final int tinta, suave, relleno, borde, tarjeta, acento, sobre;
    private final boolean noche;

    Dibujo(Context c, Modelo m, float w, float h, boolean noche) {
        // tope de ~900 mil puntos: más no se nota y el sistema rechaza widgets muy pesados
        float d = Math.min(c.getResources().getDisplayMetrics().density, (float) Math.sqrt(900_000 / (w * h)));
        mapa = Bitmap.createBitmap(Math.max(1, Math.round(w * d)), Math.max(1, Math.round(h * d)), Bitmap.Config.ARGB_8888);
        mapa.setDensity(Math.round(160 * d));
        g = new Canvas(mapa);
        g.scale(d, d);
        this.w = w; this.h = h; this.noche = noche;
        letra = Math.min(1.15f, c.getResources().getConfiguration().fontScale);
        tinta = noche ? 0xFFF2F2F2 : 0xFF0F0F0F;
        suave = noche ? 0xFFA4A4A4 : 0xFF585858;
        relleno = noche ? 0xFF242424 : 0xFFEDEDED;
        borde = noche ? 0xFF2B2B2B : 0xFFDCDCDC;
        tarjeta = noche ? 0xFF121212 : 0xFFFCFCFC;
        sobre = noche ? 0xFF0B0B0B : 0xFFFCFCFC;
        acento = m.acento[noche ? 1 : 0];
    }

    static int mezcla(int a, int b, float q) {
        int r = 0xFF;
        for (int s = 16; s >= 0; s -= 8) r = r << 8 | Math.round((a >> s & 255) * q + (b >> s & 255) * (1 - q));
        return r;
    }

    /** Fondo de un bloque de materia: pastel en claro; en oscuro, translúcido sobre la tarjeta. */
    static int bloque(Modelo.Materia m, boolean noche) { return noche ? mezcla(m.fondo, 0xFF121212, .24f) : m.fondo; }

    /** El mismo bloque, más fuerte: la clase en curso. */
    static int lleno(Modelo.Materia m, boolean noche) { return mezcla(m.borde, bloque(m, noche), noche ? .4f : .5f); }

    /** El camino que le falta a la barra, dentro de un bloque. */
    static int riel(Modelo.Materia m, boolean noche) { return mezcla(m.borde, bloque(m, noche), .22f); }

    /** El nombre si cabe; si no, la primera palabra; si tampoco, recortada: «Arquit.» */
    static String abreviar(String s, float tam, float ancho) {
        TextPaint p = new TextPaint();
        p.setTextSize(tam);
        p.setTypeface(NORMAL);
        if (p.measureText(s) <= ancho) return s;
        String a = s.split(" ")[0];
        return p.measureText(a) <= ancho ? a : a.substring(0, p.breakText(a, true, ancho - p.measureText("."), null)) + ".";
    }

    private void texto(String s, float x, float y, float tam, int color, boolean fuerte, Paint.Align al) {
        tx.setTextSize(tam * letra);
        tx.setColor(color);
        tx.setTextAlign(al);
        tx.setTypeface(fuerte ? FUERTE : NORMAL);
        g.drawText(s, x, y - (tx.ascent() + tx.descent()) / 2, tx);
    }

    private void caja(float x0, float y0, float x1, float y1, float r, int color) {
        p.setStyle(Paint.Style.FILL);
        p.setColor(color);
        g.drawRoundRect(new RectF(x0, y0, x1, y1), r, r, p);
    }

    Dibujo semana(Modelo m, java.time.LocalDateTime ahora) {
        LocalDate hoy = ahora.toLocalDate();
        int ultimo = 4, ini = 24 * 60, fin = 0;
        for (Modelo.Clase c : m.clases) { ultimo = Math.max(ultimo, c.dia); ini = Math.min(ini, c.ini); fin = Math.max(fin, c.fin); }
        if (fin == 0) { ini = 7 * 60; fin = 18 * 60; }
        ini = ini / 60 * 60;
        fin = (fin + 59) / 60 * 60;
        boolean fechas = h >= 210; // con espacio, cada día lleva su número
        float izq = 22 * letra, arriba = (fechas ? 38 : 24) * letra, col = (w - izq) / (ultimo + 1), esc = (h - arriba) / (fin - ini);
        int dh = Modelo.dia(hoy);
        LocalDate lunes = hoy.minusDays(dh).plusDays(dh > ultimo ? 7 : 0);
        for (int d = 0; d <= ultimo; d++) {
            boolean es = d == dh;
            float x = izq + col * (d + .5f);
            if (es) caja(x - col / 2, 0, x + col / 2, h, 10, relleno); // la columna de hoy
            String n = col < 27 * letra ? DIAS[d].substring(0, 1) : DIAS[d];
            if (fechas) {
                texto(n, x, 8 * letra, 11, es ? acento : suave, es, Paint.Align.CENTER);
                if (es) caja(x - 12 * letra, 15 * letra, x + 12 * letra, 34 * letra, 9.5f * letra, acento);
                texto(String.valueOf(lunes.plusDays(d).getDayOfMonth()), x, 24.5f * letra, 14, es ? sobre : tinta, true, Paint.Align.CENTER);
            } else {
                if (es) caja(x - Math.min(col / 2 - 1, 18 * letra), 2, x + Math.min(col / 2 - 1, 18 * letra), arriba - 4, 8, acento);
                texto(n, x, arriba / 2 - 1, 12, es ? sobre : suave, es, Paint.Align.CENTER);
            }
        }
        int paso = 60; // una hora cada tanto, según el espacio
        while (paso * esc < 20 * letra) paso += 60;
        for (int t = ini; t < fin; t += paso) {
            float y = arriba + (t - ini) * esc;
            p.setColor(borde);
            p.setStrokeWidth(.8f);
            g.drawLine(izq, y, w, y, p);
            int hh = t / 60;
            texto(String.valueOf(m.h12 ? (hh % 12 == 0 ? 12 : hh % 12) : hh), izq - 6, y + 7 * letra, 11, suave, false, Paint.Align.RIGHT);
        }
        for (int i = 0; i < m.clases.size(); i++) {
            Modelo.Clase c = m.clases.get(i);
            int antes = 0, juntas = 1; // las que se cruzan van lado a lado
            for (int j = 0; j < m.clases.size(); j++) {
                Modelo.Clase o = m.clases.get(j);
                if (j != i && o.dia == c.dia && o.ini < c.fin && o.fin > c.ini) { juntas++; if (j < i) antes++; }
            }
            float an = col / juntas, x0 = izq + col * c.dia + an * antes + 1, x1 = x0 + an - 2, y0 = arriba + (c.ini - ini) * esc + 1, y1 = arriba + (c.fin - ini) * esc - 1;
            float va = new Modelo.Cuando(c, lunes.plusDays(c.dia)).parte(ahora);
            caja(x0, y0, x1, y1, 6, va > 0 && va < 1 ? lleno(c.m, noche) : bloque(c.m, noche)); // la de ahora, más fuerte
            p.setStyle(Paint.Style.STROKE);
            p.setStrokeWidth(1.2f);
            p.setColor(c.m.borde);
            g.drawRoundRect(new RectF(x0 + .6f, y0 + .6f, x1 - .6f, y1 - .6f), 5.5f, 5.5f, p);
            p.setStyle(Paint.Style.FILL);
            parrafo(c.m.nombre, c.salon, x0 + 4, y0 + 3, x1 - x0 - 6, y1 - y0 - 5);
        }
        return this;
    }

    /** El nombre con palabras recortadas para que quepan (nunca partidas) y, si sobra alto, el salón. */
    private void parrafo(String s, String salon, float x, float y, float an, float al) {
        tx.setTextSize(11 * letra);
        tx.setColor(tinta);
        tx.setTextAlign(Paint.Align.LEFT);
        tx.setTypeface(NORMAL);
        float renglon = tx.getFontMetrics().descent - tx.getFontMetrics().ascent;
        int caben = (int) (al / renglon);
        if (caben < 1 || an < 14) return;
        boolean con = salon != null && !salon.isEmpty() && caben >= 3 && an >= 30;
        List<String> l = new ArrayList<>();
        for (String p : s.split(" ")) {
            String u = l.isEmpty() ? null : l.get(l.size() - 1) + " " + p;
            if (u != null && tx.measureText(u) <= an) l.set(l.size() - 1, u);
            else if (u == null || p.length() > 3 || !p.equals(p.toLowerCase())) l.add(p.substring(0, tx.breakText(p, true, an, null)));
        }
        int n = Math.min(l.size(), con ? caben - 1 : caben);
        for (int i = 0; i < n; i++) g.drawText(l.get(i), x, y + renglon * i - tx.getFontMetrics().ascent, tx);
        if (!con) return;
        tx.setColor(mezcla(tinta, noche ? 0xFF404040 : 0xFFBBBBBB, .7f));
        g.drawText(salon.substring(0, tx.breakText(salon, true, an, null)), x, y + renglon * n - tx.getFontMetrics().ascent, tx);
    }

    /** El día acostado: las clases en su sitio y la hora de ahora. `min` < 0: es otro día. */
    Dibujo linea(Modelo m, LocalDate d, int min, boolean horas) {
        int ini = 24 * 60, fin = 0;
        List<Modelo.Clase> l = new ArrayList<>();
        for (Modelo.Clase c : m.clases) if (c.dia == Modelo.dia(d)) { l.add(c); ini = Math.min(ini, c.ini); fin = Math.max(fin, c.fin); }
        if (l.isEmpty()) { ini = 7 * 60; fin = 18 * 60; }
        if (min >= 0 && min < ini) ini = Math.max(min, ini - 120); // antes de la primera se ve cuánto falta
        ini = ini / 60 * 60;
        fin = (fin + 59) / 60 * 60;
        float y1 = h - (horas ? 17 * letra : 0) - 2, y0 = Math.max(3, y1 - 46), alto = y1 - y0, esc = w / (fin - ini);
        caja(0, y0, w, y1, 7, relleno);
        for (Modelo.Clase c : l) {
            float x0 = (c.ini - ini) * esc + .75f, x1 = (c.fin - ini) * esc - .75f;
            boolean ya = min >= c.fin;
            caja(x0, y0, x1, y1, 7, ya ? mezcla(bloque(c.m, noche), relleno, .45f) : min >= c.ini ? lleno(c.m, noche) : bloque(c.m, noche));
            p.setStyle(Paint.Style.STROKE);
            p.setStrokeWidth(1.2f);
            p.setColor(ya ? mezcla(c.m.borde, relleno, .4f) : c.m.borde);
            g.drawRoundRect(new RectF(x0 + .6f, y0 + .6f, x1 - .6f, y1 - .6f), 6.4f, 6.4f, p);
            p.setStyle(Paint.Style.FILL);
            if (alto >= 18 * letra && x1 - x0 >= 34) texto(abreviar(c.m.nombre, 12 * letra, x1 - x0 - 10), (x0 + x1) / 2, (y0 + y1) / 2, 12, ya ? suave : tinta, false, Paint.Align.CENTER);
        }
        int paso = 60;
        while (paso * esc < 40 * letra) paso += 60;
        for (int t = ini; horas && t <= fin; t += paso) {
            int hh = t / 60 % 24;
            float x = (t - ini) * esc;
            texto(m.h12 ? (hh % 12 == 0 ? 12 : hh % 12) + (hh < 12 ? " AM" : " PM") : String.valueOf(hh), x < 16 ? 0 : x > w - 16 ? w : x, h - 7 * letra, 11, suave, false, x < 16 ? Paint.Align.LEFT : x > w - 16 ? Paint.Align.RIGHT : Paint.Align.CENTER);
        }
        if (min >= ini && min <= fin) {
            float x = Math.max(3, Math.min(w - 3, (min - ini) * esc));
            caja(x - 2.6f, y0 - 3, x + 2.6f, y1 + 2, 2.6f, tarjeta); // un filo claro la separa del bloque
            caja(x - 1.3f, y0 - 3, x + 1.3f, y1 + 2, 1.3f, noche ? 0xFFF87171 : 0xFFC62828);
        }
        return this;
    }

    /* ───────────── Amigos ───────────── */

    private static final int AHORA_CLARO = 0xFFC62828, AHORA_NOCHE = 0xFFF87171;

    /** Las horas sobre las barras de Amigos, con la de ahora en rojo. `min` < 0: es otro día. */
    Dibujo eje(Modelo m, int ini, int fin, int min) {
        float esc = w / (fin - ini), y = h / 2;
        tx.setTextSize(11 * letra);
        tx.setTypeface(NORMAL);
        boolean corto = m.h12 && tx.measureText("12 PM") + 10 > 2 * 60 * esc; // sin «AM»: no caben
        float ancho = tx.measureText(m.h12 && !corto ? "12 PM" : "20") + 10;
        int paso = 60;
        while (paso * esc < ancho && paso < 360) paso += 60;
        if (paso == 180 || paso == 300) paso += 60; // de 2 en 2 o de 4 en 4: se leen mejor
        float x0 = -1, x1 = -1;
        String ya = null;
        if (min >= ini && min <= fin) { // la hora de ahora tapa las que le caigan encima
            ya = m.hora(min);
            if (corto) ya = ya.replace(" AM", "").replace(" PM", "");
            float an = tx.measureText(ya) + 10 * letra, x = (min - ini) * esc;
            x0 = Math.max(0, Math.min(w - an, x - an / 2)); x1 = x0 + an;
        }
        for (int t = (ini + paso - 1) / paso * paso; t <= fin; t += paso) {
            if (t == ini || t == fin) continue; // en las puntas se cortaría
            int hh = t / 60 % 24;
            String s = m.h12 ? (hh % 12 == 0 ? 12 : hh % 12) + (corto ? "" : hh < 12 ? " AM" : " PM") : String.valueOf(hh);
            float x = (t - ini) * esc, mitad = tx.measureText(s) / 2;
            if (x - mitad < 0 || x + mitad > w || (ya != null && x + mitad + 8 > x0 && x - mitad - 8 < x1)) continue;
            texto(s, x, y, 11, suave, false, Paint.Align.CENTER);
        }
        if (ya != null) {
            caja(x0, y - 8.5f * letra, x1, y + 8.5f * letra, 6, noche ? AHORA_NOCHE : AHORA_CLARO);
            texto(ya, (x0 + x1) / 2, y, 11, noche ? 0xFF140404 : 0xFFFFFFFF, true, Paint.Align.CENTER);
        }
        return this;
    }

    /**
     * El día de una persona en una barra, con la misma escala que las demás: lo lleno es clase o plan; lo vacío, rato libre.
     * Fina (como en el celular) o alta, con el nombre de cada clase si cabe (como en el PC). `min` < 0: es otro día.
     */
    Dibujo barra(List<Modelo.Rato> l, Modelo.Materia color, int ini, int fin, int min) {
        float esc = w / (fin - ini), r = Math.min(h / 2, 7);
        boolean alta = h >= 20 * letra;
        caja(0, 0, w, h, r, relleno);
        for (Modelo.Rato x : l) {
            float x0 = Math.max(0, (x.ini - ini) * esc) + .75f, x1 = Math.min(w, (x.fin - ini) * esc) - .75f;
            if (x1 - x0 < 1) continue;
            boolean paso = min >= x.fin, va = min >= x.ini && !paso;
            int borde = x.plan ? acento : color.borde;
            if (!alta) { // fina: el color de la persona; lo que ya pasó, apagado
                caja(x0, 0, x1, h, r, paso ? mezcla(borde, relleno, .35f) : borde);
                continue;
            }
            int fondo = x.plan ? acento : va ? lleno(color, noche) : bloque(color, noche);
            caja(x0, 0, x1, h, r, paso ? mezcla(fondo, relleno, .45f) : fondo);
            if (!x.plan) {
                p.setStyle(Paint.Style.STROKE);
                p.setStrokeWidth(1.2f);
                p.setColor(paso ? mezcla(borde, relleno, .4f) : borde);
                g.drawRoundRect(new RectF(x0 + .6f, .6f, x1 - .6f, h - .6f), r - .6f, r - .6f, p);
                p.setStyle(Paint.Style.FILL);
            }
            if (x.nombre != null && !x.nombre.isEmpty() && x1 - x0 >= 30 * letra && h >= 22 * letra) {
                String n = abreviar(x.nombre, 12 * letra, x1 - x0 - 10);
                if (n.length() > 2) texto(n, (x0 + x1) / 2, h / 2, 12, x.plan ? sobre : paso ? suave : tinta, x.plan, Paint.Align.CENTER);
            }
        }
        if (min >= ini && min <= fin) {
            float x = Math.max(1.5f, Math.min(w - 1.5f, (min - ini) * esc));
            caja(x - 2.4f, 0, x + 2.4f, h, 2.4f, tarjeta); // un filo claro la separa del bloque
            caja(x - 1.2f, 0, x + 1.2f, h, 1.2f, noche ? AHORA_NOCHE : AHORA_CLARO);
        }
        return this;
    }

    /** Foto en círculo con un aro de su color; sin foto, sus iniciales sobre su color. Como PersonAvatar de la web. */
    Dibujo cara(Bitmap foto, Modelo.Materia color, String nombre) {
        float c = w / 2, aro = Math.max(1.5f, w * .06f);
        p.setColor(color.borde);
        g.drawCircle(c, c, c, p);
        if (foto != null) {
            android.graphics.BitmapShader sh = new android.graphics.BitmapShader(foto, android.graphics.Shader.TileMode.CLAMP, android.graphics.Shader.TileMode.CLAMP);
            android.graphics.Matrix mx = new android.graphics.Matrix();
            float q = (w - 2 * aro) / foto.getWidth();
            mx.setScale(q, q);
            mx.postTranslate(aro, aro);
            sh.setLocalMatrix(mx);
            Paint f = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
            f.setShader(sh);
            g.drawCircle(c, c, c - aro, f);
            return this;
        }
        p.setColor(bloque(color, noche));
        g.drawCircle(c, c, c - aro, p);
        StringBuilder ini = new StringBuilder();
        for (String s : nombre.trim().split("\\s+")) if (!s.isEmpty() && ini.length() < 2) ini.appendCodePoint(Character.toUpperCase(s.codePointAt(0)));
        texto(ini.toString(), c, c, w * .36f / letra, tinta, true, Paint.Align.CENTER);
        return this;
    }

    /** Semanas en columnas (la de hoy, al final) y días en filas. */
    Dibujo constancia(Modelo m, LocalDate hoy) {
        float lado = h / 7, izq = w >= 200 && lado >= 11 ? 16 * letra : 0;
        int sem = Math.max(4, Math.min(20, (int) ((w - izq) / Math.min(lado, 22))));
        float col = (w - izq) / sem, cuadro = Math.min(Math.min(col, lado), 24) * .84f;
        LocalDate lunes = hoy.minusDays(Modelo.dia(hoy));
        if (izq > 0) for (int d = 0; d < 7; d += 2) texto(DIAS[d].substring(0, 1), 1, lado * (d + .5f), 11, suave, false, Paint.Align.LEFT);
        for (int s = 0; s < sem; s++) for (int d = 0; d < 7; d++) {
            LocalDate f = lunes.minusDays(7L * (sem - 1 - s)).plusDays(d);
            if (f.isAfter(hoy)) continue;
            float q = m.estudio(f) / (float) Math.max(1, m.metaEstudio), x = izq + col * (s + .5f), y = lado * (d + .5f), b = cuadro / 2, a = Math.max(b, Math.min(col * .84f, cuadro * 1.6f) / 2), r = cuadro * .24f;
            // cuatro tonos; el más fuerte es el día en que cumpliste la meta
            caja(x - a, y - b, x + a, y + b, r, q <= 0 ? relleno : q >= 1 ? acento : mezcla(acento, relleno, q < .34f ? .3f : q < .67f ? .5f : .7f));
            if (!f.equals(hoy)) continue;
            p.setStyle(Paint.Style.STROKE);
            p.setStrokeWidth(1.4f);
            p.setColor(tinta);
            g.drawRoundRect(new RectF(x - a + .7f, y - b + .7f, x + a - .7f, y + b - .7f), r, r, p);
            p.setStyle(Paint.Style.FILL);
        }
        return this;
    }

    Dibujo mes(List<Modelo.Evento> eventos, LocalDate hoy) {
        LocalDate uno = hoy.withDayOfMonth(1);
        int hueco = Modelo.dia(uno), n = hoy.lengthOfMonth(), filas = (hueco + n + 6) / 7;
        float arriba = 20 * letra, col = w / 7, fil = (h - arriba) / filas, r = Math.max(9.5f, Math.min(Math.min(col / 2 - 1, fil / 2 - 4), 15 * letra));
        boolean junto = r < 11;
        for (int d = 0; d < 7; d++) texto(DIAS[d].substring(0, 1), col * (d + .5f), arriba / 2 - 1, 12, suave, false, Paint.Align.CENTER);
        for (int i = 1; i <= n; i++) {
            LocalDate f = uno.withDayOfMonth(i);
            int k = hueco + i - 1;
            float x = col * (k % 7 + .5f), y = arriba + fil * (k / 7) + r + .5f;
            boolean es = f.equals(hoy);
            List<Integer> puntos = new ArrayList<>();
            for (Modelo.Evento e : eventos) if (e.fecha.equals(f) && puntos.size() < 3) puntos.add(e.m != null ? e.m.borde : acento);
            if (es) caja(x - r, y - r, x + r, y + r, r, acento);
            else if (!puntos.isEmpty() && !junto) caja(x - r, y - r, x + r, y + r, r, relleno);
            texto(String.valueOf(i), x, y, junto ? 12 / letra : 13, es ? sobre : f.isBefore(hoy) ? suave : tinta, es || !puntos.isEmpty(), Paint.Align.CENTER);
            for (int j = 0; j < puntos.size(); j++) {
                p.setColor(puntos.get(j));
                g.drawCircle(x + (j - (puntos.size() - 1) / 2f) * 6, y + r + (junto ? 2 : 3.5f), 2.3f, p);
            }
        }
        return this;
    }

    Dibujo anillo(float parte) { return anillo(parte, Math.max(6, w * .085f), relleno, acento); }

    Dibujo anillo(float parte, float gr, int riel, int va) {
        float r = (Math.min(w, h) - gr) / 2;
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(gr);
        p.setStrokeCap(Paint.Cap.ROUND);
        p.setColor(riel);
        g.drawCircle(w / 2, h / 2, r, p);
        p.setColor(va);
        if (parte > 0) g.drawArc(new RectF(w / 2 - r, h / 2 - r, w / 2 + r, h / 2 + r), -90, 360 * Math.min(1, parte), false, p);
        return this;
    }

    /** Los últimos siete días de estudio; hoy, al final y en el color de énfasis. */
    Dibujo dias(int[] min, int meta, LocalDate hoy) {
        float pie = 16 * letra, col = w / 7, al = h - pie;
        int max = Math.max(1, meta);
        for (int x : min) max = Math.max(max, x);
        for (int i = 0; i < 7; i++) {
            float x = col * (i + .5f), b = Math.min(col / 2 - 2, 8);
            caja(x - b, 0, x + b, al, 4, relleno);
            if (min[i] > 0) caja(x - b, al - Math.max(6, al * min[i] / max), x + b, al, 4, i == 6 ? acento : mezcla(acento, tarjeta, .5f));
            texto(DIAS[Modelo.dia(hoy.minusDays(6 - i))].substring(0, 1), x, al + pie / 2 + 1, 11, i == 6 ? tinta : suave, i == 6, Paint.Align.CENTER);
        }
        return this;
    }

    /** Lo acumulado en cada materia, sobre 5, con la marca de la meta. */
    Dibujo notas(List<Modelo.Nota> l) {
        int n = Math.min(l.size(), Math.max(1, (int) (h / (26 * letra))));
        float fil = Math.min(h / n, 40 * letra), y0 = (h - fil * n) / 2;
        for (int i = 0; i < n; i++) {
            Modelo.Nota x = l.get(i);
            float b = y0 + fil * i + fil / 2 + 7 * letra, t = b - 10 * letra;
            tx.setTextSize(12 * letra);
            tx.setTypeface(NORMAL);
            texto(TextUtils.ellipsize(x.m.nombre, tx, w - 36 * letra, TextUtils.TruncateAt.END).toString(), 0, t, 12, tinta, false, Paint.Align.LEFT);
            texto(x.vacia ? "–" : Vista.num(x.acumulado), w, t, 12, tinta, true, Paint.Align.RIGHT);
            caja(0, b, w, b + 5, 2.5f, relleno);
            if (x.acumulado > 0) caja(0, b, Math.max(5, (float) (w * Math.min(1, x.acumulado / 5))), b + 5, 2.5f, x.m.borde);
            float q = (float) (w * x.meta / 5);
            caja(q - .8f, b - 2, q + .8f, b + 7, .8f, tinta);
        }
        return this;
    }
}
