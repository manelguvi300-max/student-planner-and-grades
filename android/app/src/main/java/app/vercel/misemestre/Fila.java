package app.vercel.misemestre;

/** Una fila de lista: clase, evento, nota o faltas. */
final class Fila {
    String izq1, izq2, titulo, sub, der, ir;
    Modelo.Materia m;
    boolean bloque; // con el color de la materia de fondo, como en el horario; si no, solo un punto
    boolean separa, raya; // no es una fila: es un rato libre (con rayas) o el nombre de un día
    Modelo.Cuando ahora;   // la clase en curso: dice cuánto queda y lleva barra
    int lineas = 1; // del título
    int tono;       // color del texto de la derecha (0 = normal)
    int barra = -1; // 0 a 100, del color de la materia
}
