# Integración de fuentes agronómicas de Drive — 28/12/2026

## Qué se añadió
- Administración / Biblioteca de campo: importación de un manifiesto JSON con vista previa e importación transaccional. Agrupa las 22 combinaciones de etapa y condición en 12 fichas. Conserva las 9 descripciones originales y 136 referencias de imágenes en un paquete privado, sin duplicar entradas ya importadas ni publicar automáticamente.
- Edición de cada ficha importada: selector de las imágenes de referencia originales, por etapa. Permite incorporar una portada o hasta las cinco imágenes adicionales del carrusel existente; conserva el resto de fuentes localmente. La cuenta administrativa confirma los derechos antes de cargar cada imagen.
- Suelo y fertilización / Fuentes y muestreos: preparar en lote los archivos locales comprobados mediante el importador de fuentes existente, y guardar los originales explícitamente. Los GeoJSON agregan muestras por identificador y conservan las alertas de ubicación, cultivo, fecha y altitud.
- El asistente de reportes busca solo fichas publicadas y revisadas de plagas, enfermedades y deficiencias que correspondan al cultivo y etapa. Gemini puede sugerir hasta tres identificadores existentes; la API descarta identificadores inventados. La web y Flutter explican que las fichas son de consulta, no un diagnóstico.
- Los libros con vínculos externos se archivan como evidencia documental privada. El guardia de ejecución de Excel sigue rechazando macros, vínculos externos y archivos inseguros. No se evalúan fórmulas arbitrarias de origen.

## Archivos locales (ignorados por Git)
- `.local/knowledge-manifest-20261228.json`: paquete real, con constancia de Keyli de que el material de fórmulas fue revisado por agrónomos.
- `.local/AgroCIC-fuentes-agronomicas.zip`: originales relevantes de Drive (183).
- `.local/drive-agrocic-20261228/`: extracción privada, huellas SHA-256 verificadas; 136 fotos, cuatro Excel, dos GeoJSON, informes y materiales técnicos. No incluye instaladores ejecutables ni gestión empresarial ajena al motor.

## Uso en la aplicación
1. Instalar la migración `202612280001_drive_knowledge_import.sql` en el entorno donde se vaya a trabajar. El bootstrap transaccional ya incluye la misma migración. No se ha aplicado a la base remota.
2. Desde una cuenta administrativa: Biblioteca de campo → Importar base de conocimiento → Cargar paquete de Drive preparado → Importar fichas y conservar fuentes.
3. Abrir una ficha y elegir imágenes apropiadas con la confirmación de derechos de uso. La aplicación conserva las fuentes, y la galería permanece editable.
4. Suelo y fertilización → Fuentes y muestreos → Fuentes originales del Drive de AgroCIC → Preparar archivos → Guardar originales y agregar muestras pendientes. Se debe verificar el vínculo muestra/parcela antes de habilitar uso individual de suelo.
5. Métodos y reglas: el motor de café 1.9.0 y sus pruebas ya existen. Los métodos de café, cacao y arroz se conservan como fuentes; la ampliación de cultivos requiere traducir operaciones a la definición admitida por el motor, comprobar unidades y comparar casos de ejemplo. No se activa una fórmula únicamente por cargar el Excel.

## Hallazgos técnicos
- Los dos GeoJSON contienen 7 y 42 puntos: 49 en total. Los 49 presentan al menos una advertencia; 35 no declaran cultivo. Las alertas no significan que las mediciones sean incorrectas: deben contrastarse con la muestra y la localidad.
- Tres libros (café, cacao y arroz) pasan el lector XLSX. El archivo Interpretacion cafe AGROCIC 2.xlsx contiene ocho referencias de fórmulas a un libro externo y una referencia rota en Calculos!H42; se archiva completo y no se elimina ni se modifica ninguna fórmula del original.
- El programa existente de café 1.9.0 reproduce tablas de extracción, clasificación, balances y repartición; preserva límites documentados. No se ha añadido una dosis de fertilización no reproducida ni se ha cambiado su lógica.

## Límites del cambio
Los cambios son locales: el código no fue desplegado, ni las migraciones ni las cargas fueron ejecutadas contra una base de producción. La publicación de fichas, las autorizaciones individuales de análisis y el cierre de las dependencias técnicas siguen los flujos existentes. Las fotos originales no se convierten automáticamente en un modelo entrenado ni se exponen al agricultor sin selección.


## Fuente única oficial (decisión de Keyli)
La segunda migración `202612280002_official_drive_only.sql` retira el contenido agronómico anterior de los canales activos sin borrarlo ni modificar las parcelas, reportes, labores realizadas, muestras o historiales. Las fichas con descripción oficial del paquete fijado por SHA-256 se pueden publicar directamente; las faltantes se conservan sin inventar texto. No se publican imágenes sin verificar sus permisos. Las muestras regionales utilizables por el motor deben proceder de uno de los 23 originales oficiales; las muestras propias de los agricultores siguen siendo mediciones privadas válidas en su flujo normal.

No hay que repetir la revisión agronómica del contenido. Ocho clasificaciones de la hoja de interpretación (D18 y D21-D24, D26-D28) se incorporan con fuente y unidad; el cálculo de dosis anterior queda deshabilitado porque no se ha probado que toda su lógica replique las fórmulas oficiales. Los tres libros independientes se reproducen con un intérprete restringido (Café 98/98, Cacao 97/97, Arroz 492/492, total 687/687). Se puede verificar desde el panel de fuentes sin ejecutar Excel ni usar macros. La conexión de estos resultados con planes de parcelas reales requiere mapear los parámetros de cada escenario sin reutilizar mediciones de un agricultor en otro. El Excel avanzado sigue pendiente de su dependencia AGROCIC_4_corregido.xlsx y la referencia rota H42. CIC y CaCO3 requieren cotejar unidades. Esta migración debe probarse en staging y cargarse junto al paquete oficial; no ejecutarla sola en producción, porque retiraría recomendaciones y fichas anteriores antes de incorporar las nuevas.

## Preparación para el piloto
La migración 202612280003 crea un depósito privado y un catálogo de originales accesible solamente a administración. La API de Vercel puede leer y verificar el SHA-256 de los documentos y las fotos sin copiar el material privado al repositorio. Los 183 originales se deduplican por hash, conservando sus 183 referencias. Las fotos adjuntas a fichas siguen requiriendo autorización de uso. Los 49 puntos oficiales se cotejan con las muestras existentes por identificador, sin duplicar registros.
