// Los tiempos con nombre (ADR-0611, ADR-0784), para lo que se anima desde JavaScript o espera a que termine un movimiento del CSS.
// La fuente son las variables de `app/globals.css` (`--t-cambio`, `--t-hoja`, `--t-momento`; `--t-resp` no
// está aquí porque un color no se anima desde JavaScript); `lib/tiempos-con-nombre.test.ts` cruza los
// dos lados, así que un número no cambia en uno solo. Un temporizador en pareja con una clase usa el mismo nombre que ella.

/** Algo cambia de lugar o de estado, se abre, o se va. */
export const T_CAMBIO = 160;
/** Algo entra. */
export const T_HOJA = 260;
/** Una vez y por algo: una barra que se llena, un trazo, una cifra que cuenta. */
export const T_MOMENTO = 480;
