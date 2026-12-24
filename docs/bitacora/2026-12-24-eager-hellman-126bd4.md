## 2026-12-24 (La baja de una empresa aliada sí se va a aplicar sola)
Qué hice: el trabajo de cada madrugada que aplica las bajas ya puede llamar a su función: le faltaba el permiso a la llave del servidor y fallaba todos los días. Migración `20261224170000`, con su prueba y su control.
Por qué así: solo se abre al servidor; ninguna cuenta de la app puede aplicarla. Las otras funciones que llaman los trabajos programados ya tenían su permiso.
Felipe se lleva: hoy no hay ninguna baja pedida, así que la primera corrida no borra nada. La migración se pegó en producción el mismo día, con su OK; falta ver la corrida de las 3:50.
