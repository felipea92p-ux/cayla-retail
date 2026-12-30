## 2026-12-30 (Los controles que decían «bien» sin haber mirado)
Qué hice: arreglé el aviso de SQL huérfano, que no arrancaba desde el 16 de noviembre; puse en el CI las ocho pruebas de dos personas a la vez y la de
los candados de categorías; apagué la copia guardada de `test` y `typecheck`; y el CI compara ahora las 1 200 llamadas del ERP con la base del PR.
Por qué así: GitHub bloqueó el disparador que usaba el aviso en repos públicos. Reabrirlo era aflojar una protección; barrer con cada push cubre lo mismo.
Felipe se lleva: de las pruebas que nadie corría, una llevaba dos meses rota. No escondía un error del ERP, pero nadie lo habría sabido.
