## 2026-12-29 (Comprobantes de proveedor responde más rápido, y dos momentos con rebote)
Qué hice: evalué la skill de transitions.dev (no se instala) y armé una maqueta de Comprobantes en tres versiones; Felipe eligió pieza por pieza y quedó aplicado: seis a los tiempos con nombre, y con rebote y desenfoque las cifras de Por pagar y el visto de «Pagada». Después borré el CSS de Comprobantes que ninguna pantalla usaba.
Por qué así: el detalle seguía al ritmo de antes de ADR-0611 y su contenido tardaba 1 s en quedar quieto; ahora 0,4 s. El rebote va solo donde algo pasa pocas veces.
Felipe se lleva: una factura que abre en menos de la mitad del tiempo, y una prueba que impide que el rebote aparezca en otra pantalla sin que él lo elija.
