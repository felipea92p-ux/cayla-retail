## 2026-12-30 (Las lecturas pesadas hacen fila)
Qué hice: un cupo dentro de la base para las lecturas pesadas de Finanzas (2 a la vez, las demás esperan o se van con «ocupada»), una fila en la web que las reintenta sola, y «Te toca» y el refresco del catálogo ya no recalculan Finanzas. Nace apagado.
Por qué así: la base es el único punto por el que pasan todas las lecturas, venga de donde venga el pedido; y cobrar nunca hace fila, porque el cupo solo rige para lecturas. Antes del arreglo escribí la prueba que reproduce la caída: sin cupo, Postgres cae por memoria; con cupo, pasa.
Felipe se lleva: esta etapa protege, no acelera. Con tres personas en Finanzas a la vez las pantallas se llenan por turno; lo que las hace rápidas es la etapa 2. Falta pegar la migración y encender el cupo.
