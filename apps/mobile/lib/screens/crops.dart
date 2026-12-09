import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/api.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/ui.dart';
import '../widgets/parcel_location_picker.dart';
import 'work.dart' show ActivityHistoryPage;
import 'parcel_services.dart' show ModalityPage;

final _parcelChecks = <AppState>{};

Future<void> openCropWizard(
  BuildContext context, {
  bool replace = false,
}) async {
  final state = context.read<AppState>();
  final actor = state.userId;
  if (!_parcelChecks.add(state)) return;
  try {
    final capacity = asJson(await state.api.get('/me/modality'));
    if (!context.mounted || state.userId != actor) return;
    final limit = capacity['parcel_limit'];
    final active = capacity['active_parcels'];
    final premium = capacity['code'] == 'premium';
    if (capacity.containsKey('parcel_limit') && limit == null) {
      await _showParcelLimit(context, pending: true, premium: premium);
    } else if (limit is! int || active is! int) {
      showMessage(context, 'No pudimos comprobar el cupo de tu plan.');
    } else if (active >= limit) {
      await _showParcelLimit(
        context,
        pending: false,
        premium: premium,
        limit: limit,
      );
    } else {
      final route = MaterialPageRoute<void>(
        builder: (_) => const CropWizardPage(),
      );
      final navigator = Navigator.of(context);
      if (replace) {
        await navigator.pushReplacement(route);
      } else {
        await navigator.push(route);
      }
    }
  } catch (_) {
    if (context.mounted && state.userId == actor) {
      showMessage(
        context,
        'No pudimos comprobar el cupo de tu plan. Vuelve a intentarlo.',
      );
    }
  } finally {
    _parcelChecks.remove(state);
  }
}

Future<void> _showParcelLimit(
  BuildContext context, {
  required bool pending,
  required bool premium,
  int? limit,
}) async {
  final plan = premium ? 'Premium' : 'Gratuito';
  final capacity =
      limit == null
          ? ''
          : limit == 1
          ? ' Puedes tener 1 parcela activa.'
          : ' Puedes tener hasta $limit parcelas activas.';
  final details = await showDialog<bool>(
    context: context,
    builder:
        (dialogContext) => AlertDialog(
          icon: const Icon(Icons.grass_outlined),
          title: Text(
            pending
                ? 'Cupo de parcelas en configuración'
                : 'Límite de parcelas alcanzado',
            textAlign: TextAlign.center,
          ),
          content: Text(
            pending
                ? 'El cupo del plan $plan está pendiente de configuración.'
                : 'Ya ocupaste el cupo de tu plan $plan.$capacity\n\nPuedes cambiar de plan o archivar una parcela activa para liberar espacio y conservar su historial.',
            textAlign: TextAlign.center,
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('Entendido'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              child: const Text('Cambiar plan'),
            ),
          ],
        ),
  );
  if (details == true && context.mounted) {
    await pushPage(context, const ModalityPage());
  }
}

Future<void> confirmDeleteParcel(BuildContext context, Json crop) async {
  final state = context.read<AppState>();
  final cropId = stringOf(crop['id']);
  final approved = await confirmAction(
    context,
    title: 'Eliminar parcela',
    message:
        '${stringOf(crop['name'])} y sus reportes, tareas, labores y planes se eliminarán definitivamente.',
    confirm: 'Eliminar parcela',
  );
  if (!approved || !context.mounted) return;
  try {
    await state.deleteCrop(cropId);
    if (context.mounted) showMessage(context, 'Parcela eliminada.');
  } catch (failure) {
    if (context.mounted) showMessage(context, errorMessage(failure));
  }
}

class FirstParcel extends StatelessWidget {
  const FirstParcel({super.key, this.apply = false});
  final bool apply;

  @override
  Widget build(BuildContext context) => Center(
    child: ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 430),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 28),
        child: Column(
          children: [
            Image.asset(
              apply
                  ? 'assets/images/apply-care.webp'
                  : 'assets/images/first-parcel.webp',
              width: (MediaQuery.sizeOf(context).width * .38).clamp(
                110.0,
                175.0,
              ),
              height: 145,
              fit: BoxFit.contain,
              excludeFromSemantics: true,
            ),
            gap,
            Text(
              apply
                  ? 'Cuida tu cultivo paso a paso'
                  : 'El primer paso empieza en tu parcela',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            smallGap,
            Text(
              apply
                  ? 'Registra tu parcela para consultar su plan de fertilización y las tareas recomendadas.'
                  : 'Registra un cultivo y comienza a construir su historia, una observación a la vez.',
              textAlign: TextAlign.center,
              style: TextStyle(color: context.agroColors.muted, fontSize: 15),
            ),
            const SizedBox(height: 22),
            PrimaryButton(
              'Registrar mi primer cultivo',
              icon: Icons.add,
              onPressed: () => openCropWizard(context),
            ),
          ],
        ),
      ),
    ),
  );
}

class CropListPage extends StatelessWidget {
  const CropListPage({super.key});
  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    return AgroPage(
      title: 'Mis parcelas',
      subtitle: '${state.crops.length} parcela(s) activa(s)',
      bottom:
          state.crops.isEmpty
              ? null
              : PrimaryButton(
                'Agregar cultivo',
                icon: Icons.add,
                orange: true,
                onPressed: () => openCropWizard(context),
              ),
      child: RefreshIndicator(
        onRefresh: state.refresh,
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            for (final crop in state.crops) ...[
              Surface(
                onTap: () async {
                  await state.selectCrop(crop['id'] as String);
                  if (context.mounted) Navigator.pop(context);
                },
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(15),
                      child: CropTypeImage(crop: crop, height: 130),
                    ),
                    smallGap,
                    SizedBox(
                      width: double.infinity,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 4),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    cropTitle(crop),
                                    style:
                                        Theme.of(context).textTheme.titleLarge,
                                  ),
                                  smallGap,
                                  Text(
                                    crop['area_ha'] == null
                                        ? 'Superficie por completar'
                                        : '${crop['area_ha']} ha',
                                    style: TextStyle(
                                      color: context.agroColors.muted,
                                      fontSize: 12,
                                    ),
                                  ),
                                  Text(
                                    stageLabels[crop['stage']] ??
                                        'Etapa por confirmar',
                                  ),
                                  smallGap,
                                  StatusPill(
                                    state.selectedCropId == crop['id']
                                        ? 'Activo'
                                        : 'Cultivo independiente',
                                  ),
                                  smallGap,
                                  Text(
                                    stringOf(
                                      crop['location_label'],
                                      'Sin ubicación',
                                    ),
                                    style: TextStyle(
                                      color: context.agroColors.muted,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            Icon(
                              Icons.arrow_forward,
                              color: context.agroColors.orange,
                            ),
                          ],
                        ),
                      ),
                    ),
                    TextButton.icon(
                      style: TextButton.styleFrom(
                        foregroundColor: context.agroColors.error,
                      ),
                      onPressed: () => confirmDeleteParcel(context, crop),
                      icon: const Icon(Icons.delete_outline),
                      label: const Text('Eliminar parcela'),
                    ),
                  ],
                ),
              ),
              gap,
            ],
            if (state.crops.isEmpty) const FirstParcel(),
          ],
        ),
      ),
    );
  }
}

class CropWizardPage extends StatefulWidget {
  const CropWizardPage({super.key});
  @override
  State<CropWizardPage> createState() => _CropWizardPageState();
}

class _CropWizardPageState extends State<CropWizardPage> {
  final form = GlobalKey<FormState>();
  final name = TextEditingController();
  final area = TextEditingController();
  final location = TextEditingController();
  final variety = TextEditingController();
  final latitude = TextEditingController();
  final longitude = TextEditingController();
  int step = 0;
  String stage = 'unknown';
  String? typeId;
  DateTime? plantedAt;
  bool busy = false;
  bool loadingTypes = true;
  String search = '';
  String? error;
  List<Json> types = [];
  @override
  void initState() {
    super.initState();
    loadTypes();
  }

  Future<void> loadTypes() async {
    try {
      final result = asList(
        await context.read<AppState>().api.get('/catalog/crop-types'),
      );
      if (mounted) {
        setState(() {
          types = result;
          error = null;
        });
      }
    } catch (failure) {
      if (mounted) setState(() => error = errorMessage(failure));
    } finally {
      if (mounted) setState(() => loadingTypes = false);
    }
  }

  @override
  void dispose() {
    for (final field in [name, area, location, variety, latitude, longitude]) {
      field.dispose();
    }
    super.dispose();
  }

  Future<void> next() async {
    if (step == 0) {
      if (typeId == null) {
        showMessage(context, 'Elige un tipo de cultivo.');
        return;
      }
      setState(() => step = 1);
      return;
    }
    if (!form.currentState!.validate()) return;
    if (step == 1) {
      setState(() => step = 2);
      return;
    }
    final lat = double.tryParse(latitude.text.replaceAll(',', '.'));
    final lng = double.tryParse(longitude.text.replaceAll(',', '.'));
    if ((lat == null) != (lng == null) ||
        lat != null && (lat < -90 || lat > 90) ||
        lng != null && (lng < -180 || lng > 180)) {
      showMessage(
        context,
        'Completa ambas coordenadas con un valor válido, o deja ambas vacías.',
      );
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    final state = context.read<AppState>();
    try {
      final crop = asJson(
        await state.api.post('/crops', {
          'crop_type_id': typeId,
          'name': name.text.trim(),
          'stage': stage,
          if (area.text.trim().isNotEmpty)
            'area_ha': double.parse(area.text.replaceAll(',', '.')),
          if (location.text.trim().isNotEmpty)
            'location_label': location.text.trim(),
          if (variety.text.trim().isNotEmpty) 'variety': variety.text.trim(),
          if (plantedAt != null)
            'planted_at': plantedAt!.toIso8601String().substring(0, 10),
          if (lat != null) 'latitude': lat,
          if (lng != null) 'longitude': lng,
        }),
      );
      await state.refresh();
      await state.selectCrop(crop['id'] as String);
      if (mounted) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute<void>(builder: (_) => const CropCreatedPage()),
        );
      }
    } catch (failure) {
      if (!mounted) return;
      final code = parcelLimitCode(failure);
      if (code == null) {
        setState(() => error = errorMessage(failure));
      } else {
        await _showParcelLimit(
          context,
          pending: code == 'PARCEL_LIMIT_PENDING',
          premium: state.profile['modality'] == 'premium',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => AgroPage(
    title:
        [
          '¿Qué vas a cultivar?',
          'Dale un espacio a tu cultivo',
          'Ubica tu parcela',
        ][step],
    subtitle:
        'Paso ${step + 1} de 3 · ${['Elige el tipo de cultivo', 'Los datos que conoces son suficientes para empezar', 'Una ubicación aproximada también sirve'][step]}',
    bottom: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        PrimaryButton(
          step == 2 ? 'Guardar cultivo' : 'Continuar',
          orange: true,
          busy: busy,
          onPressed: next,
        ),
        if (step > 0)
          TextButton(
            onPressed: busy ? null : () => setState(() => step--),
            child: const Text('Volver al paso anterior'),
          ),
      ],
    ),
    child: Form(
      key: form,
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          LinearProgressIndicator(
            value: (step + 1) / 3,
            minHeight: 4,
            borderRadius: BorderRadius.circular(8),
          ),
          const SizedBox(height: 24),
          if (step == 0) ...[
            TextField(
              onChanged:
                  (value) =>
                      setState(() => search = value.trim().toLowerCase()),
              decoration: InputDecoration(
                hintText: 'Buscar cultivo',
                prefixIcon: Icon(Icons.search, color: context.agroColors.green),
              ),
            ),
            const SizedBox(height: 20),
            if (loadingTypes) const Center(child: CircularProgressIndicator()),
            LayoutBuilder(
              builder: (context, constraints) {
                final items =
                    types
                        .where(
                          (type) => stringOf(
                            type['name'],
                          ).toLowerCase().contains(search),
                        )
                        .toList();
                if (!loadingTypes && error == null && items.isEmpty) {
                  return const EmptyState(
                    title: 'Sin coincidencias',
                    message: 'Prueba con otro nombre de cultivo.',
                  );
                }
                final columns = constraints.maxWidth > 520 ? 3 : 2;
                final width =
                    (constraints.maxWidth - (columns - 1) * 12) / columns;
                return GridView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  itemCount: items.length,
                  gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: columns,
                    crossAxisSpacing: 12,
                    mainAxisSpacing: 12,
                    mainAxisExtent:
                        width / 1.25 +
                        62 * MediaQuery.textScalerOf(context).scale(16) / 16,
                  ),
                  itemBuilder: (context, index) {
                    final type = items[index];
                    final selected = typeId == type['id'];
                    return Semantics(
                      selected: selected,
                      label: stringOf(type['name']),
                      child: Material(
                        color: context.agroColors.surface,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(19),
                          side: BorderSide(
                            color:
                                selected
                                    ? context.agroColors.green
                                    : context.agroColors.border,
                            width: selected ? 2 : 1,
                          ),
                        ),
                        clipBehavior: Clip.antiAlias,
                        child: InkWell(
                          onTap:
                              () =>
                                  setState(() => typeId = type['id'] as String),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Expanded(
                                child: Stack(
                                  fit: StackFit.expand,
                                  children: [
                                    if (type['slug'] == 'otro')
                                      Icon(
                                        Icons.add_circle_outline,
                                        color: context.agroColors.accent,
                                        size: 46,
                                      )
                                    else
                                      Image.asset(
                                        'assets/images/${cropImage({'crop_type': type})}',
                                        fit: BoxFit.cover,
                                      ),
                                    if (selected)
                                      Positioned(
                                        top: 10,
                                        right: 10,
                                        child: CircleAvatar(
                                          radius: 13,
                                          backgroundColor:
                                              context.agroColors.action,
                                          child: Icon(
                                            Icons.check,
                                            size: 18,
                                            color: context.agroColors.onAction,
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                              Padding(
                                padding: const EdgeInsets.all(13),
                                child: Text(
                                  stringOf(type['name']),
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontSize: 17,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                );
              },
            ),
            const SizedBox(height: 20),
            const ActionRow(
              icon: Icons.eco_outlined,
              title: 'Cada cultivo conservará sus propios registros.',
              trailing: SizedBox.shrink(),
            ),
          ],
          if (step == 1) ...[
            formField(
              'Nombre de la parcela',
              name,
              required: true,
              hint: 'Ej. El Mirador',
            ),
            formField(
              'Superficie en hectáreas (opcional)',
              area,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              validator: (value) {
                if (value == null || value.trim().isEmpty) return null;
                final number = double.tryParse(value.replaceAll(',', '.'));
                return number == null || number <= 0
                    ? 'Escribe un número mayor que cero.'
                    : null;
              },
            ),
            DropdownButtonFormField<String>(
              isExpanded: true,
              initialValue: stage,
              decoration: const InputDecoration(
                labelText: 'Etapa declarada del cultivo',
              ),
              items:
                  stageLabels.entries
                      .map(
                        (entry) => DropdownMenuItem(
                          value: entry.key,
                          child: Text(entry.value),
                        ),
                      )
                      .toList(),
              onChanged: (value) => setState(() => stage = value ?? 'unknown'),
            ),
            gap,
            formField('Variedad (opcional)', variety),
            OutlinedButton.icon(
              onPressed: () async {
                final result = await showDatePicker(
                  context: context,
                  initialDate: plantedAt ?? DateTime.now(),
                  firstDate: DateTime(1980),
                  lastDate: DateTime.now(),
                );
                if (result != null && mounted) {
                  setState(() => plantedAt = result);
                }
              },
              icon: const Icon(Icons.calendar_month_outlined),
              label: Text(
                plantedAt == null
                    ? 'Fecha de siembra o trasplante (opcional)'
                    : dateLabel(plantedAt!.toIso8601String()),
              ),
            ),
            gap,
            Text(
              'Puedes completar o corregir estos datos más adelante.',
              style: TextStyle(color: context.agroColors.muted),
            ),
          ],
          if (step == 2) ...[
            formField(
              'Localidad o distrito (opcional)',
              location,
              hint: 'Ej. Rioja, San Martín',
            ),
            ParcelLocationPicker(
              latitude: latitude,
              longitude: longitude,
              locality: location,
              onChanged: () {
                if (error != null) setState(() => error = null);
              },
            ),
          ],
          if (error != null)
            ErrorPanel(error!, onRetry: step == 0 ? loadTypes : null),
        ],
      ),
    ),
  );
}

class CropCreatedPage extends StatelessWidget {
  const CropCreatedPage({super.key});
  @override
  Widget build(BuildContext context) => AgroPage(
    title: 'Tu cultivo ya tiene su espacio',
    child: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const SizedBox(height: 32),
        Icon(
          Icons.check_circle_outline,
          color: context.agroColors.accent,
          size: 80,
        ),
        const SizedBox(height: 28),
        const CropContext(),
        gap,
        Text(
          'Ahora puedes registrar observaciones, organizar tareas y seguir lo que ocurre en tu parcela.',
          textAlign: TextAlign.center,
          style: TextStyle(color: context.agroColors.muted),
        ),
        const SizedBox(height: 32),
        PrimaryButton(
          'Ir a mi cultivo',
          orange: true,
          onPressed:
              () => Navigator.of(context).popUntil((route) => route.isFirst),
        ),
        gap,
        OutlinedButton(
          onPressed: () => openCropWizard(context, replace: true),
          child: const Text('Agregar otro cultivo'),
        ),
      ],
    ),
  );
}

class CropOverviewPage extends StatelessWidget {
  const CropOverviewPage({super.key});

  @override
  Widget build(BuildContext context) {
    final crop = context.watch<AppState>().crop;
    if (crop == null) return const SizedBox.shrink();
    return AgroPage(
      title: 'Ficha de la parcela',
      bottom: PrimaryButton(
        'Editar ficha',
        icon: Icons.edit_outlined,
        onPressed: () => pushPage(context, const CropDetailsPage()),
      ),
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: CropTypeImage(crop: crop, height: 160),
          ),
          gap,
          Text(
            cropTitle(crop),
            style: Theme.of(context).textTheme.headlineMedium,
          ),
          smallGap,
          Surface(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const StatusPill('Cultivo'),
                smallGap,
                Text(
                  'Etapa · ${stageLabels[crop['stage']] ?? 'Por confirmar'}',
                ),
                Text(
                  'Variedad · ${stringOf(crop['variety'], 'Sin registrar')}',
                ),
                const Divider(),
                const StatusPill('Parcela'),
                smallGap,
                Text(
                  crop['area_ha'] == null
                      ? 'Superficie por completar'
                      : 'Superficie · ${crop['area_ha']} ha',
                ),
                Text(
                  'Localidad · ${stringOf(crop['location_label'], 'Sin registrar')}',
                ),
              ],
            ),
          ),
          gap,
          ActionRow(
            icon: Icons.history,
            title: 'Historial de la parcela',
            onTap: () => pushPage(context, const ActivityHistoryPage()),
          ),
        ],
      ),
    );
  }
}

class CropDetailsPage extends StatefulWidget {
  const CropDetailsPage({super.key});
  @override
  State<CropDetailsPage> createState() => _CropDetailsPageState();
}

class _CropDetailsPageState extends State<CropDetailsPage> {
  final form = GlobalKey<FormState>();
  late final TextEditingController name;
  late final TextEditingController location;
  late final TextEditingController area;
  late final TextEditingController variety;
  late final TextEditingController latitude;
  late final TextEditingController longitude;
  late final String cropId;
  String stage = 'unknown';
  bool busy = false;
  String? error;
  @override
  void initState() {
    super.initState();
    final crop = context.read<AppState>().crop!;
    cropId = crop['id'] as String;
    name = TextEditingController(text: stringOf(crop['name']));
    location = TextEditingController(text: stringOf(crop['location_label']));
    area = TextEditingController(text: stringOf(crop['area_ha']));
    variety = TextEditingController(text: stringOf(crop['variety']));
    latitude = TextEditingController(text: stringOf(crop['latitude']));
    longitude = TextEditingController(text: stringOf(crop['longitude']));
    stage = stringOf(crop['stage'], 'unknown');
  }

  @override
  void dispose() {
    for (final controller in [
      name,
      location,
      area,
      variety,
      latitude,
      longitude,
    ]) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    if (!form.currentState!.validate()) return;
    final lat = double.tryParse(latitude.text.replaceAll(',', '.'));
    final lng = double.tryParse(longitude.text.replaceAll(',', '.'));
    if ((lat == null) != (lng == null) ||
        lat != null && (lat < -90 || lat > 90) ||
        lng != null && (lng < -180 || lng > 180)) {
      showMessage(context, 'Revisa ambas coordenadas.');
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    final state = context.read<AppState>();
    try {
      await state.api.patch('/crops/$cropId', {
        'name': name.text.trim(),
        'location_label': location.text.trim(),
        'area_ha':
            area.text.trim().isEmpty
                ? null
                : double.parse(area.text.replaceAll(',', '.')),
        'variety': variety.text.trim(),
        'stage': stage,
        'latitude': lat,
        'longitude': lng,
      });
      await state.refresh();
      if (mounted) {
        showMessage(context, 'Datos del cultivo guardados.');
        Navigator.pop(context);
      }
    } catch (failure) {
      if (mounted) setState(() => error = errorMessage(failure));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AgroPage(
      title: 'Editar parcela',
      bottom: PrimaryButton(
        'Guardar cambios',
        busy: busy,
        onPressed: save,
        orange: true,
      ),
      child: Form(
        key: form,
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            const CropContext(),
            gap,
            formField('Nombre de la parcela', name, required: true),
            formField(
              'Superficie (ha)',
              area,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              validator:
                  (value) =>
                      value != null &&
                              value.trim().isNotEmpty &&
                              (double.tryParse(value.replaceAll(',', '.')) ??
                                      -1) <=
                                  0
                          ? 'Escribe un área mayor que cero.'
                          : null,
            ),
            DropdownButtonFormField<String>(
              isExpanded: true,
              initialValue: stage,
              decoration: const InputDecoration(labelText: 'Etapa'),
              items:
                  stageLabels.entries
                      .map(
                        (entry) => DropdownMenuItem(
                          value: entry.key,
                          child: Text(entry.value),
                        ),
                      )
                      .toList(),
              onChanged: (value) => stage = value ?? 'unknown',
            ),
            gap,
            formField('Localidad', location),
            Surface(
              padding: EdgeInsets.zero,
              child: ExpansionTile(
                leading: Icon(
                  Icons.place_outlined,
                  color: context.agroColors.accent,
                ),
                title: const Text('Ubicación de la parcela'),
                subtitle: const Text('Ver mapa y editar coordenadas'),
                childrenPadding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
                children: [
                  ParcelLocationPicker(
                    latitude: latitude,
                    longitude: longitude,
                    locality: location,
                    onChanged: () {
                      if (error != null) setState(() => error = null);
                    },
                  ),
                ],
              ),
            ),
            ExpansionTile(
              title: const Text('Datos opcionales'),
              children: [formField('Variedad', variety)],
            ),
            if (error != null) ErrorPanel(error!),
            const SizedBox(height: 20),
            TextButton.icon(
              onPressed:
                  busy
                      ? null
                      : () async {
                        final approved = await confirmAction(
                          context,
                          title: 'Archivar este cultivo',
                          message:
                              'El cultivo dejará de aparecer entre tus cultivos activos. Sus registros se conservarán.',
                          confirm: 'Archivar',
                        );
                        if (!approved || !context.mounted) return;
                        final state = context.read<AppState>();
                        try {
                          await state.api.delete('/crops/$cropId');
                          await state.refresh();
                          if (context.mounted) Navigator.pop(context);
                        } catch (failure) {
                          if (context.mounted) {
                            showMessage(context, errorMessage(failure));
                          }
                        }
                      },
              icon: const Icon(Icons.archive_outlined),
              label: const Text('Archivar cultivo'),
            ),
          ],
        ),
      ),
    );
  }
}
