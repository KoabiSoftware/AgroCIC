-- Public catalogs and educational content only; no demo farmers or credentials.
insert into public.crop_types(id,slug,name,image,active) values
 ('00000000-0000-4000-a000-000000000001','cacao','Cacao','cacao.webp',true),
 ('00000000-0000-4000-a000-000000000002','cafe','Café','cafe.webp',true),
 ('00000000-0000-4000-a000-000000000003','maiz','Maíz','maiz.webp',true),
 ('00000000-0000-4000-a000-000000000004','otro','Otro cultivo','hero-farm.webp',true)
on conflict(id) do nothing;
insert into public.courses(id,slug,title,description,image,published) values
 ('10000000-0000-4000-a000-000000000001','observa-tu-cultivo','Observa tu cultivo','Aprende a describir y registrar lo que ves en tus plantas.','farmer.webp',false),
 ('10000000-0000-4000-a000-000000000002','conoce-tu-suelo','Conoce tu suelo','Organiza observaciones y documentos del suelo de tu parcela.','soil.webp',false),
 ('10000000-0000-4000-a000-000000000003','buenas-practicas','Buenas prácticas en el campo','Lleva un registro claro de tus labores y herramientas.','tools.webp',false)
on conflict(id) do nothing;
insert into public.lessons(id,course_id,title,body,position) values
 ('20000000-0000-4000-a000-000000000001','10000000-0000-4000-a000-000000000001','Cómo observar las hojas','Observa cambios de color, forma o textura. Describe lo que ves sin asumir una causa. En el reporte, indica si observaste pocas o muchas plantas afectadas y cuándo comenzó el cambio. Una fotografía por sí sola puede no ser suficiente para identificar el problema.',1),
 ('20000000-0000-4000-a000-000000000002','10000000-0000-4000-a000-000000000001','Toma una fotografía útil','Limpia la lente y busca luz natural. Toma una imagen general de la planta y otra cercana de la zona que te preocupa. Evita filtros y conserva el contexto. Añade las fotos al cultivo y parcela correctos antes de guardar.',2),
 ('20000000-0000-4000-a000-000000000003','10000000-0000-4000-a000-000000000001','Registra y da seguimiento','Guarda la fecha, lo observado y las labores recientes. Si el problema cambia, agrega una nueva observación. Puedes solicitar revisión del agrónomo desde el reporte; la aplicación te mostrará si la solicitud está pendiente o ya tiene respuesta.',3),
 ('20000000-0000-4000-a000-000000000004','10000000-0000-4000-a000-000000000002','Describe las condiciones','Anota la humedad que observas y si hay zonas con acumulación de agua. Identifica el lugar y la fecha. Estas observaciones complementan un análisis del suelo; no lo reemplazan.',1),
 ('20000000-0000-4000-a000-000000000005','10000000-0000-4000-a000-000000000002','Organiza tu análisis del suelo','Adjunta el documento completo y registra la fecha de muestreo y el área a la que corresponde. Conserva las unidades y los datos del laboratorio. Pide a un profesional que interprete los resultados para tu cultivo y etapa.',2),
 ('20000000-0000-4000-a000-000000000006','10000000-0000-4000-a000-000000000002','Antes de preparar un plan','Reúne el cultivo, la etapa, la superficie y las aplicaciones anteriores. Si desconoces un dato, indícalo. El plan permanecerá como borrador hasta solicitar y recibir una revisión; no se calculan dosis a partir del número de registros.',3),
 ('20000000-0000-4000-a000-000000000007','10000000-0000-4000-a000-000000000003','Prepara tu labor','Revisa la tarea, el estado de las herramientas y las indicaciones del fabricante. Ten a mano el plan que corresponda a la parcela. Una lista de preparación no confirma que la actividad ya se haya realizado.',1),
 ('20000000-0000-4000-a000-000000000008','10000000-0000-4000-a000-000000000003','Registra lo que realizaste','Después de la labor, guarda su fecha real, observaciones y resultado. Selecciona parcial cuando quede trabajo por hacer. Si corresponde, registra producto, cantidad y unidad sin confundirlos con una recomendación de dosis.',2),
 ('20000000-0000-4000-a000-000000000009','10000000-0000-4000-a000-000000000003','Revisa tu historial','Consulta las labores de cada cultivo por separado. Un registro guardado sin conexión sigue pendiente hasta que la aplicación confirme su sincronización. Tu aprendizaje se conserva entre campañas y no desbloquea ni bloquea ayuda agronómica.',3)
on conflict(id) do nothing;
insert into public.agronomic_rules(id,slug,title,body,active) values
 ('30000000-0000-4000-a000-000000000001','registro-con-contexto','Registrar con contexto','Conserva fecha, ubicación, fotos generales y cercanas, y una descripción de los cambios observados. No confirmes causas sólo por el color de las hojas.',false),
 ('30000000-0000-4000-a000-000000000002','plan-con-revision','Plan con revisión profesional','La información del suelo, cultivo, etapa e historial debe revisarse antes de recomendar aplicaciones. La lluvia o la actividad en la app no ajustan automáticamente las dosis.',false)
on conflict(id) do nothing;
