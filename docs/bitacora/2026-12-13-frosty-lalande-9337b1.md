# 2026-12-13 · Propietario: anotar por otra persona en «Mis compras» (ADR-0741)

- Un Propietario elige a alguien en «Mis compras», ve su pantalla y anota su compra, gasto o plata: queda de esa persona, firmado por quien lo tecleó.
- La lista de Propietarios se maneja en Colaboradores ▸ Roles y accesos; arranca solo con Felipe. La plata así anotada entra confirmada.
- **Nada en producción todavía:** falta pegar `20261213182000` (tres partes) y publicar la web, las dos con OK de Felipe.
- El modo no se cae en silencio (dos horas, otra pestaña, otra cuenta) y «quien compró no recibe» alcanza a quien anotó por otro.
- Armar la base desde cero destapó un choque de ayudantes `pg_temp` que habría dejado el CI en rojo para todos; corregido antes de abrir el PR.
