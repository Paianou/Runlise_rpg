/* As regras da mesa contra o SRD 5.1 (testes/srd/auditar.mjs, com o
   recorte testes/srd/referencia.json). Qualquer divergência — um número,
   uma classe, uma condição que falta — faz este teste falhar. As notas
   (o que foi decidido manter) só aparecem, não falham. */
(async () => {
  const auditoria = await import('../srd/auditar.mjs');
  console.log((auditoria.divergencias.length === 0 ? 'OK   ' : 'FALHA') + ' regras conferidas contra o SRD 5.1: ' + auditoria.divergencias.length + ' divergências (' + auditoria.notas.length + ' notas)');
  auditoria.divergencias.forEach((d) => console.log('FALHA ' + d));
  process.exit(auditoria.divergencias.length ? 1 : 0);
})();
