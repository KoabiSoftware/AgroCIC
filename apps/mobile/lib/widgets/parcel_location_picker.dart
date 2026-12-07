import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/app_state.dart';
import '../core/models.dart';
import '../core/parcel_location.dart';
import '../core/theme.dart';
import 'ui.dart';

class ParcelLocationPicker extends StatefulWidget {
  const ParcelLocationPicker({
    super.key,
    required this.latitude,
    required this.longitude,
    this.locality,
    this.onChanged,
    this.source = const DeviceParcelLocationSource(),
    this.showTiles = true,
  });
  final TextEditingController latitude;
  final TextEditingController longitude;
  final TextEditingController? locality;
  final VoidCallback? onChanged;
  final ParcelLocationSource source;
  final bool showTiles;
  @override
  State<ParcelLocationPicker> createState() => _ParcelLocationPickerState();
}

class _ParcelLocationPickerState extends State<ParcelLocationPicker>
    with TickerProviderStateMixin, WidgetsBindingObserver {
  final map = MapController();
  late final AnimationController movement;
  late final AnimationController pulse;
  StreamSubscription<ParcelFix>? subscription;
  Timer? manualDebounce;
  LatLng? point;
  double? accuracy;
  String? locationError;
  bool locating = false, tracking = false, mapReady = false, writing = false;
  int epoch = 0;
  int localityRequest = 0;
  String suggestedLocality = '';
  String usedSuggestion = '';
  String mode = 'Sin punto seleccionado';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    point = parseParcelPoint(widget.latitude.text, widget.longitude.text);
    if (point != null) mode = 'Coordenadas guardadas';
    movement = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 650),
    );
    pulse = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1400),
    );
    widget.latitude.addListener(manualChanged);
    widget.longitude.addListener(manualChanged);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    epoch++;
    unawaited(subscription?.cancel());
    manualDebounce?.cancel();
    widget.latitude.removeListener(manualChanged);
    widget.longitude.removeListener(manualChanged);
    movement.dispose();
    pulse.dispose();
    map.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if ((state == AppLifecycleState.paused ||
            state == AppLifecycleState.hidden ||
            state == AppLifecycleState.detached) &&
        (tracking || locating)) {
      stopTracking();
      setState(() => mode = 'Ubicación pausada · punto conservado');
    }
  }

  void stopTracking() {
    epoch++;
    unawaited(subscription?.cancel());
    subscription = null;
    pulse.stop();
    setState(() {
      tracking = false;
      locating = false;
    });
  }

  void moveTo(LatLng target) {
    if (!mapReady) return;
    movement.stop();
    if (MediaQuery.disableAnimationsOf(context)) {
      map.move(target, 16);
      return;
    }
    final begin = map.camera.center;
    final zoom = map.camera.zoom;
    void tick() {
      final t = Curves.easeInOutCubic.transform(movement.value);
      map.move(
        LatLng(
          begin.latitude + (target.latitude - begin.latitude) * t,
          begin.longitude + (target.longitude - begin.longitude) * t,
        ),
        zoom + (16 - zoom) * t,
      );
    }

    movement.addListener(tick);
    movement
        .forward(from: 0)
        .whenCompleteOrCancel(() => movement.removeListener(tick));
  }

  void setPoint(LatLng next, {double? meters, required String label}) {
    writing = true;
    widget.latitude.text = next.latitude.toStringAsFixed(6);
    widget.longitude.text = next.longitude.toStringAsFixed(6);
    writing = false;
    setState(() {
      point = next;
      accuracy = meters;
      mode = label;
      locationError = null;
    });
    widget.onChanged?.call();
    moveTo(next);
  }

  void manualChanged() {
    if (writing) return;
    localityRequest++;
    if (tracking || locating) stopTracking();
    widget.onChanged?.call();
    manualDebounce?.cancel();
    manualDebounce = Timer(const Duration(milliseconds: 450), () {
      if (!mounted) return;
      final next = parseParcelPoint(
        widget.latitude.text,
        widget.longitude.text,
      );
      setState(() {
        point = next;
        accuracy = null;
        locationError = null;
        suggestedLocality = '';
        mode =
            next == null
                ? 'Completa ambas coordenadas'
                : 'Punto indicado manualmente';
      });
      if (next != null) moveTo(next);
    });
  }

  Future<void> identifyLocality(LatLng selected) async {
    final field = widget.locality;
    if (field == null) return;
    final request = ++localityRequest;
    setState(() => suggestedLocality = '');
    try {
      final result = asJson(
        await context.read<AppState>().api.get(
          '/geography/parcel-location?latitude=${selected.latitude}&longitude=${selected.longitude}',
        ),
      );
      if (!mounted || request != localityRequest) return;
      final label = result['locality'];
      if (label is! String || label.isEmpty) return;
      if (field.text.trim().isEmpty || field.text == usedSuggestion) {
        field.text = label;
        usedSuggestion = label;
      } else if (field.text != label) {
        setState(() => suggestedLocality = label);
      }
    } catch (_) {
      // The selected point and the user's place name remain available offline.
    }
  }

  void useFix(ParcelFix fix) {
    if (!fix.point.latitude.isFinite || !fix.point.longitude.isFinite) return;
    setPoint(
      fix.point,
      meters: fix.accuracy.isFinite && fix.accuracy >= 0 ? fix.accuracy : null,
      label: 'Ubicación en vivo',
    );
  }

  Future<void> locate() async {
    if (locating || tracking) return;
    final request = ++epoch;
    manualDebounce?.cancel();
    setState(() {
      locating = true;
      locationError = null;
      mode = 'Buscando señal GPS…';
    });
    try {
      final fix = await widget.source.locate();
      if (!mounted || request != epoch) return;
      useFix(fix);
      unawaited(identifyLocality(fix.point));
      setState(() {
        locating = false;
        tracking = true;
      });
      if (!MediaQuery.disableAnimationsOf(context)) pulse.repeat();
      subscription = widget.source.watch().listen(
        (fix) {
          if (mounted && request == epoch) useFix(fix);
        },
        onError: (_) {
          if (!mounted || request != epoch) return;
          stopTracking();
          setState(() {
            mode = 'Último punto conservado';
            locationError =
                'Se interrumpió la señal GPS. Puedes reintentar o ajustar el punto manualmente.';
          });
        },
        onDone: () {
          if (!mounted || request != epoch) return;
          stopTracking();
          setState(() => mode = 'Último punto conservado');
        },
      );
    } on TimeoutException {
      if (mounted && request == epoch) {
        setState(
          () =>
              locationError =
                  'El GPS tardó en responder. Acércate a un lugar abierto o marca el punto manualmente.',
        );
      }
    } catch (failure) {
      if (mounted && request == epoch) {
        setState(
          () =>
              locationError = failure.toString().replaceFirst(
                'Exception: ',
                '',
              ),
        );
      }
    } finally {
      if (mounted && request == epoch) {
        setState(() {
          locating = false;
          if (!tracking && locationError != null) {
            mode = 'Ubicación no disponible';
          }
        });
      }
    }
  }

  String? validateCoordinate(String? value, bool latitude) {
    if (widget.latitude.text.trim().isEmpty &&
        widget.longitude.text.trim().isEmpty) {
      return null;
    }
    final number = double.tryParse((value ?? '').trim().replaceAll(',', '.'));
    final limit = latitude ? 90 : 180;
    return number == null ||
            !number.isFinite ||
            number < -limit ||
            number > limit
        ? 'Usa un valor entre -$limit y $limit.'
        : null;
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      ClipRRect(
        borderRadius: BorderRadius.circular(20),
        child: SizedBox(
          height: 280,
          child: Stack(
            children: [
              FlutterMap(
                mapController: map,
                options: MapOptions(
                  initialCenter: point ?? const LatLng(-9.19, -75.015),
                  initialZoom: point == null ? 5 : 16,
                  onMapReady: () {
                    mapReady = true;
                    if (point != null) moveTo(point!);
                  },
                  onTap: (_, next) {
                    stopTracking();
                    setPoint(next, label: 'Punto elegido en el mapa');
                    unawaited(identifyLocality(next));
                  },
                ),
                children: [
                  if (widget.showTiles)
                    TileLayer(
                      urlTemplate:
                          'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                      userAgentPackageName: 'io.agrocic.app',
                    ),
                  if (point != null && accuracy != null)
                    CircleLayer(
                      circles: [
                        CircleMarker(
                          point: point!,
                          radius: accuracy!.clamp(3, 2000),
                          useRadiusInMeter: true,
                          color: context.agroColors.green.withValues(
                            alpha: .15,
                          ),
                          borderColor: context.agroColors.green.withValues(
                            alpha: .65,
                          ),
                          borderStrokeWidth: 1.5,
                        ),
                      ],
                    ),
                  if (point != null)
                    MarkerLayer(
                      markers: [
                        Marker(
                          point: point!,
                          width: 72,
                          height: 72,
                          child: AnimatedBuilder(
                            animation: pulse,
                            builder:
                                (context, _) => Stack(
                                  alignment: Alignment.center,
                                  children: [
                                    if (tracking)
                                      Container(
                                        width: 30 + pulse.value * 40,
                                        height: 30 + pulse.value * 40,
                                        decoration: BoxDecoration(
                                          shape: BoxShape.circle,
                                          color: context.agroColors.green
                                              .withValues(
                                                alpha: .3 * (1 - pulse.value),
                                              ),
                                        ),
                                      ),
                                    Container(
                                      width: 30,
                                      height: 30,
                                      decoration: BoxDecoration(
                                        color:
                                            tracking
                                                ? context.agroColors.green
                                                : context.agroColors.orange,
                                        shape: BoxShape.circle,
                                        border: Border.all(
                                          color: Colors.white,
                                          width: 3,
                                        ),
                                        boxShadow: const [
                                          BoxShadow(
                                            color: Colors.black38,
                                            blurRadius: 8,
                                          ),
                                        ],
                                      ),
                                      child: Icon(
                                        tracking
                                            ? Icons.my_location
                                            : Icons.location_on,
                                        color: context.agroColors.background,
                                        size: 18,
                                      ),
                                    ),
                                  ],
                                ),
                          ),
                        ),
                      ],
                    ),
                  RichAttributionWidget(
                    attributions: [
                      TextSourceAttribution(
                        'OpenStreetMap contributors',
                        onTap:
                            () => launchUrl(
                              Uri.parse(
                                'https://www.openstreetmap.org/copyright',
                              ),
                            ),
                      ),
                    ],
                  ),
                ],
              ),
              if (locating)
                Positioned(
                  top: 12,
                  left: 12,
                  right: 12,
                  child: Material(
                    color: context.agroColors.background,
                    borderRadius: BorderRadius.circular(12),
                    child: Padding(
                      padding: EdgeInsets.all(13),
                      child: Row(
                        children: [
                          SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: context.agroColors.orange,
                            ),
                          ),
                          SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              'Buscando tu ubicación…',
                              style: TextStyle(fontSize: 13),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              if (point != null)
                Positioned(
                  right: 10,
                  bottom: 40,
                  child: IconButton.filled(
                    tooltip: 'Centrar en el punto',
                    style: IconButton.styleFrom(
                      backgroundColor: context.agroColors.background,
                      foregroundColor: context.agroColors.green,
                    ),
                    onPressed: () => moveTo(point!),
                    icon: const Icon(Icons.center_focus_strong),
                  ),
                ),
            ],
          ),
        ),
      ),
      const SizedBox(height: 12),
      Semantics(
        liveRegion: true,
        child: Row(
          children: [
            Icon(
              tracking ? Icons.gps_fixed : Icons.place_outlined,
              color:
                  tracking
                      ? context.agroColors.green
                      : context.agroColors.orange,
              size: 19,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                accuracy == null
                    ? mode
                    : '$mode · precisión ±${accuracy!.round()} m',
                style: TextStyle(fontSize: 12, color: context.agroColors.text),
              ),
            ),
          ],
        ),
      ),
      const SizedBox(height: 16),
      PrimaryButton(
        tracking
            ? 'Detener ubicación en vivo'
            : locating
            ? 'Buscando señal GPS…'
            : 'Usar mi ubicación en vivo',
        orange: true,
        busy: locating,
        icon: tracking ? Icons.stop_circle_outlined : Icons.my_location,
        onPressed:
            tracking
                ? () {
                  stopTracking();
                  setState(() => mode = 'Punto GPS conservado');
                  final retainedPoint = point;
                  if (retainedPoint != null) {
                    unawaited(identifyLocality(retainedPoint));
                  }
                }
                : locate,
      ),
      if (locationError != null) ...[
        const SizedBox(height: 12),
        ErrorPanel(locationError!),
      ],
      if (suggestedLocality.isNotEmpty)
        TextButton(
          onPressed: () {
            widget.locality?.text = suggestedLocality;
            usedSuggestion = suggestedLocality;
            setState(() => suggestedLocality = '');
          },
          child: Text('Usar $suggestedLocality'),
        ),
      const SizedBox(height: 12),
      Text(
        'El GPS se actualiza sólo mientras esta pantalla está abierta. Si escribes coordenadas o tocas el mapa, se detiene para respetar el punto que elijas.',
        style: TextStyle(color: context.agroColors.muted, fontSize: 12),
      ),
      const SizedBox(height: 18),
      Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: TextFormField(
              controller: widget.latitude,
              decoration: const InputDecoration(labelText: 'Latitud'),
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
                signed: true,
              ),
              validator: (value) => validateCoordinate(value, true),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: TextFormField(
              controller: widget.longitude,
              decoration: const InputDecoration(labelText: 'Longitud'),
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
                signed: true,
              ),
              validator: (value) => validateCoordinate(value, false),
            ),
          ),
        ],
      ),
      const SizedBox(height: 12),
      Text(
        'La ubicación es opcional y no mide el área de tu parcela.',
        style: TextStyle(color: context.agroColors.muted, fontSize: 12),
      ),
    ],
  );
}
