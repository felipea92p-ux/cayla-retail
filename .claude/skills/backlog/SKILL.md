---
name: backlog
description: Audita el repo real de cayla-retail y pone al día /docs/backlog/VIVAS.md, la lista corta (30 como mucho) de lo que falta construir, arreglar y mejorar.
---

1. Audita el repo de verdad: `supabase/migrations/*.sql`, `apps/web/app`, `apps/web/lib`,
   `apps/web/components`, `packages/*`. No asumas nada del backlog anterior sin
   confirmarlo contra el código. Lee también las secciones de trabajo de `/docs/backlog/`
   (una por archivo desde el 2026-09-29, ADR-0259): es ahí donde está lo pendiente reciente.
2. Compara contra lo que ya está commiteado (`git log`) y lo que sigue pendiente según
   `CLAUDE.md` (principios, gap de Fase 2 financiera, etc.).
3. Pon al día `/docs/backlog/VIVAS.md`: 30 como mucho, una por línea, con el enlace a su archivo de origen. Entra una, sale otra:
   si una nueva no le gana a ninguna, no entra. Las secciones de los demás archivos no se copian ni se mueven, y
   `/docs/BACKLOG.md` es historia. Antes de dejar o sumar una, comprueba en el código de hoy que siga abierta.
4. Para cada ítem: qué desbloquea, de qué depende, si es reversible en menos de 30
   minutos (afecta si `/decide` pregunta o ejecuta directo), y por qué importa en
   términos de negocio, no solo técnicos.
5. Actualiza también "Conceptos pendientes de enseñar" si la auditoría revela algo que
   Felipe debería entender para poder auditar ese módulo.
6. Cierra con la ÚNICA cosa que harías hoy si solo pudieras hacer una, y por qué.
