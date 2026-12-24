import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../widgets/ui.dart';

class SoilUpload extends StatefulWidget {
  const SoilUpload({super.key, required this.cropId});
  final String cropId;
  @override
  State<SoilUpload> createState() => _SoilUploadState();
}

class _SoilUploadState extends State<SoilUpload> {
  String format = 'pdf';
  String? message;
  DateTime? date;
  bool busy = false;
  final lab = TextEditingController();
  final formats = const {
    'pdf': ['pdf'],
    'image': ['jpg', 'jpeg', 'png', 'webp'],
    'geojson': ['geojson', 'json'],
  };
  String get path => '/crops/${widget.cropId}/soil-analyses';
  late Future<dynamic> history;
  @override
  void initState() {
    super.initState();
    history = context.read<AppState>().api.get(path);
  }

  @override
  void dispose() {
    lab.dispose();
    super.dispose();
  }

  Future<void> send() async {
    final api = context.read<AppState>().api;
    setState(() {
      busy = true;
      message = null;
    });
    try {
      final picked = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: formats[format],
        withData: true,
      );
      if (!mounted || picked == null) return;
      final file = picked.files.single;
      final bytes = file.bytes;
      if (bytes == null || bytes.isEmpty || bytes.length > 10 * 1024 * 1024) {
        setState(() => message = 'Elige un archivo de hasta 10 MB.');
        return;
      }
      await api.upload(
        bytes,
        file.name,
        path: path,
        metadata: {
          'format': format,
          'source': lab.text.trim(),
          if (date != null)
            'sampled_on': date!.toIso8601String().substring(0, 10),
        },
      );
      if (mounted) {
        setState(() {
          history = api.get(path);
          message = 'Análisis recibido. Pendiente de revisión.';
        });
      }
    } catch (_) {
      if (mounted) {
        setState(
          () =>
              message =
                  'No se pudo enviar. Verifica el formato seleccionado y tu conexión.',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Subir análisis')),
    body: ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text(
          'El equipo técnico revisará tu archivo privado antes de usarlo en la parcela. Máximo 10 MB.',
        ),
        gap,
        DropdownButtonFormField<String>(
          initialValue: format,
          decoration: const InputDecoration(labelText: 'Formato'),
          items: const [
            DropdownMenuItem(value: 'pdf', child: Text('PDF')),
            DropdownMenuItem(
              value: 'image',
              child: Text('Imagen JPG, PNG o WebP'),
            ),
            DropdownMenuItem(
              value: 'geojson',
              child: Text('GeoJSON de puntos'),
            ),
          ],
          onChanged: busy ? null : (v) => setState(() => format = v!),
        ),
        gap,
        TextField(
          controller: lab,
          enabled: !busy,
          maxLength: 180,
          decoration: const InputDecoration(
            labelText: 'Laboratorio (opcional)',
          ),
        ),
        TextButton(
          onPressed:
              busy
                  ? null
                  : () async {
                    final next = await showDatePicker(
                      context: context,
                      firstDate: DateTime(1900),
                      lastDate: DateTime.now(),
                      initialDate: date ?? DateTime.now(),
                    );
                    if (mounted && next != null) setState(() => date = next);
                  },
          child: Text(
            date == null
                ? 'Fecha de muestreo (opcional)'
                : date!.toIso8601String().substring(0, 10),
          ),
        ),
        FilledButton(
          onPressed: busy ? null : send,
          child: Text(
            busy ? 'Enviando…' : 'Elegir archivo y enviar a revisión',
          ),
        ),
        if (message != null) Text(message!),
        gap,
        const SectionTitle('Mis análisis'),
        FutureBuilder<dynamic>(
          future: history,
          builder: (context, snapshot) {
            if (snapshot.hasError) {
              return const Text('No se pudo consultar el historial.');
            }
            if (!snapshot.hasData) return const LinearProgressIndicator();
            final rows = asList(snapshot.data);
            if (rows.isEmpty) {
              return const Text('Aún no tienes análisis registrados.');
            }
            return Column(
              children: [
                for (final row in rows)
                  ExpansionTile(
                    title: Text(stringOf(row['source'], 'Informe de suelo')),
                    subtitle: Text(
                      row['review_status'] == 'validated'
                          ? 'Datos validados'
                          : 'En revisión',
                    ),
                    children: [
                      if (row['review_notes'] != null)
                        Text(stringOf(row['review_notes'])),
                      for (final reading in asList(row['readings']))
                        ListTile(
                          title: Text(stringOf(reading['label'])),
                          subtitle: Text(stringOf(reading['reading'])),
                        ),
                    ],
                  ),
              ],
            );
          },
        ),
      ],
    ),
  );
}

class CoffeeSchedule extends StatelessWidget {
  const CoffeeSchedule({super.key, required this.program});
  final Json program;
  String amount(dynamic n) => (n as num).toStringAsFixed(3);
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(program['system'] == 'organic' ? 'Orgánico' : 'Convencional'),
      for (final warning in program['warnings'] as List)
        Text(stringOf(warning)),
      for (int i = 1; i <= program['applications']; i++)
        ExpansionTile(
          title: Text('Abonamiento $i'),
          children: [
            for (final item in asList(program['rows']))
              if (item['rounds'] >= i)
                ListTile(
                  title: Text(stringOf(item['name'])),
                  subtitle: Text(
                    '${amount(item['kgEach'])} kg por parcela · ${amount(item['gramsPlant'])} g/planta',
                  ),
                ),
          ],
        ),
    ],
  );
}
