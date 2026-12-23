## 2026-12-23 (Cuadrar depósitos ya no dice «guardado» por otro envío)
Qué hice: «Cuadrar depósitos» y «Cambiar por lo real» solo repiten su respuesta si lo que llega es lo mismo que ya se guardó; si cambió la máquina, los días, el monto, la fecha o la nota, avisan que aquello sí se guardó y esto es distinto. Un depósito ya deshecho no vuelve como recién hecho. Migración 20261223222000.
Por qué así: las dos funciones miraban solo la llave del envío (o que el estimado ya estuviera cambiado), no el contenido. Es el mismo candado que usa «Depósito de la máquina».
Qué se rompería sin esto: tras un corte de internet, la persona corrige el monto, lee «guardado» y en el banco queda anotada la cifra anterior.
