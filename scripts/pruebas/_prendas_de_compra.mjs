/**
 * Un proveedor al que se le compra, con dos prendas en el catálogo, para las pruebas de Compras (`compras_simple_*.mjs`).
 *
 * Las prendas del seed son todas de CAYLA y las hace el Taller: su proveedor, «CAYLA SAC», es el alias con que entraban por Recibir, y
 * desde la actividad 6 de ADR-0733 (ADR-0734, `20261208173000_una_sola_puerta_del_taller.sql`) queda archivado y la base no le recibe
 * lotes. El seed trae a Textiles Andina SAC con su marca «Lana Viva», sin prendas (sumarle prendas al seed movía las cuentas de las
 * pruebas que cuentan las diez de CAYLA). Aquí se arman dos, copiando categoría, descripción y tallas de «Blusa Emma», dentro de la
 * transacción de la prueba, que termina en `rollback`.
 *
 * Deja en psql `:prov` (Textiles Andina SAC). Las prendas se llaman «Zz Compra A» y «Zz Compra B»: la prueba las lee por proveedor, en
 * orden de nombre, como antes leía las del proveedor con más prendas.
 */
export const PRENDAS_DE_COMPRA = `
select id as prov from retail.proveedores where nombre = 'Textiles Andina SAC' \\gset
insert into retail.productos (categoria_id, referencia, descripcion, marca_id, proveedor_id)
select e.categoria_id, r.referencia, e.descripcion, (select id from retail.marcas where nombre = 'Lana Viva'), :'prov'
  from retail.productos e, (values ('Zz Compra A'), ('Zz Compra B')) r(referencia)
 where e.referencia = 'Blusa Emma';
insert into retail.variantes (producto_id, color_codigo, talla_id, sku, precio, costo)
select n.id, v.color_codigo, v.talla_id, 'ZZ-' || right(n.referencia, 1) || '-' || v.sku, v.precio, v.costo
  from retail.productos n
  join retail.productos e on e.referencia = 'Blusa Emma'
  join retail.variantes v on v.producto_id = e.id
 where n.referencia in ('Zz Compra A', 'Zz Compra B');
`;
