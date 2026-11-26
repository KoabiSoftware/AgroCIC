import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:latlong2/latlong.dart';
import 'package:agrocic_mobile/core/parcel_location.dart';
import 'package:agrocic_mobile/core/theme.dart';
import 'package:agrocic_mobile/widgets/parcel_location_picker.dart';

class TestLocation extends ParcelLocationSource {
  final first = Completer<ParcelFix>();
  final updates = StreamController<ParcelFix>.broadcast();
  int requests = 0;
  @override
  Future<ParcelFix> locate() {
    requests++;
    return first.future;
  }

  @override
  Stream<ParcelFix> watch() => updates.stream;
}

Future<void> mount(
  WidgetTester tester,
  TestLocation source,
  TextEditingController lat,
  TextEditingController lng, {
  double scale = 1,
  bool reducedMotion = true,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      theme: agroTheme(),
      home: Scaffold(
        body: Form(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: MediaQuery(
              data: MediaQueryData(
                textScaler: TextScaler.linear(scale),
                disableAnimations: reducedMotion,
              ),
              child: ParcelLocationPicker(
                latitude: lat,
                longitude: lng,
                source: source,
                showTiles: false,
              ),
            ),
          ),
        ),
      ),
    ),
  );
  await tester.pump();
}

void main() {
  test(
    'manual parcel coordinates accept commas and reject nonfinite/out-of-range values',
    () {
      expect(parseParcelPoint('-8,136948', '-79,045258')?.latitude, -8.136948);
      for (final pair in [
        ('91', '0'),
        ('0', '181'),
        ('NaN', '0'),
        ('0', 'Infinity'),
        ('', '-79'),
      ]) {
        expect(parseParcelPoint(pair.$1, pair.$2), isNull);
      }
    },
  );

  for (final width in [320.0, 390.0, 600.0]) {
    testWidgets(
      'manual map updates without asking for GPS at ${width.toInt()}px and enlarged text',
      (tester) async {
        tester.view.physicalSize = Size(width, 1000);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final source = TestLocation();
        final lat = TextEditingController();
        final lng = TextEditingController();
        await mount(tester, source, lat, lng, scale: 1.4);
        lat.text = '-8.136948';
        lng.text = '-79.045258';
        await tester.pump(const Duration(milliseconds: 500));
        await tester.pump();
        expect(source.requests, 0);
        expect(find.text('Punto indicado manualmente'), findsOneWidget);
        expect(
          tester
              .widget<FlutterMap>(find.byType(FlutterMap))
              .mapController!
              .camera
              .center
              .latitude,
          closeTo(-8.136948, .000001),
        );
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
        lat.dispose();
        lng.dispose();
        await source.updates.close();
      },
    );
  }

  testWidgets(
    'GPS shows acquisition, animates the map, streams fixes and stops on manual edits',
    (tester) async {
      final source = TestLocation();
      final lat = TextEditingController();
      final lng = TextEditingController();
      await mount(tester, source, lat, lng, reducedMotion: false);
      await tester.tap(find.text('Usar mi ubicación en vivo'));
      await tester.pump();
      expect(find.text('Buscando tu ubicación…'), findsOneWidget);
      source.first.complete(const ParcelFix(LatLng(-8.13, -79.04), 8));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      final map =
          tester.widget<FlutterMap>(find.byType(FlutterMap)).mapController!;
      expect(map.camera.center.latitude, isNot(closeTo(-8.13, .000001)));
      await tester.pump(const Duration(milliseconds: 450));
      expect(map.camera.center.latitude, closeTo(-8.13, .000001));
      expect(
        find.textContaining('Ubicación en vivo · precisión ±8 m'),
        findsOneWidget,
      );
      source.updates.add(const ParcelFix(LatLng(-8.14, -79.05), 5));
      await tester.pump();
      expect(lat.text, '-8.140000');
      lat.text = '-9';
      lng.text = '-75';
      await tester.pump(const Duration(milliseconds: 500));
      await tester.pump();
      expect(source.updates.hasListener, isFalse);
      source.updates.add(const ParcelFix(LatLng(-8, -79), 5));
      await tester.pump();
      expect(lat.text, '-9');
      expect(find.text('Punto indicado manualmente'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
      lat.dispose();
      lng.dispose();
      await source.updates.close();
    },
  );

  testWidgets(
    'a GPS denial never blocks manual coordinates and no GPS runs after leaving',
    (tester) async {
      final source = TestLocation();
      final lat = TextEditingController();
      final lng = TextEditingController();
      await mount(tester, source, lat, lng);
      await tester.tap(find.text('Usar mi ubicación en vivo'));
      await tester.pump();
      source.first.completeError(
        Exception('Permiso GPS denegado; puedes usar coordenadas.'),
      );
      await tester.pump();
      expect(find.textContaining('Permiso GPS denegado'), findsOneWidget);
      lat.text = '-8';
      lng.text = '-79';
      await tester.pump(const Duration(milliseconds: 500));
      await tester.pump();
      expect(find.text('Punto indicado manualmente'), findsOneWidget);
      expect(find.textContaining('Permiso GPS denegado'), findsNothing);
      await tester.pumpWidget(const SizedBox.shrink());
      expect(source.updates.hasListener, isFalse);
      expect(tester.takeException(), isNull);
      lat.dispose();
      lng.dispose();
      await source.updates.close();
    },
  );

  testWidgets(
    'permission-sheet inactivity does not cancel acquisition; backgrounding stops live GPS',
    (tester) async {
      final source = TestLocation();
      final lat = TextEditingController();
      final lng = TextEditingController();
      await mount(tester, source, lat, lng);
      await tester.tap(find.text('Usar mi ubicación en vivo'));
      await tester.pump();
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      await tester.pump();
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pump();
      source.first.complete(const ParcelFix(LatLng(-8, -79), 6));
      await tester.pump();
      expect(source.updates.hasListener, isTrue);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      await tester.pump();
      expect(source.updates.hasListener, isFalse);
      expect(lat.text, '-8.000000');
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pump();
      await tester.pumpWidget(const SizedBox.shrink());
      lat.dispose();
      lng.dispose();
      await source.updates.close();
    },
  );

  testWidgets('a late first GPS fix cannot overwrite a manual point', (
    tester,
  ) async {
    final source = TestLocation();
    final lat = TextEditingController();
    final lng = TextEditingController();
    await mount(tester, source, lat, lng);
    await tester.tap(find.text('Usar mi ubicación en vivo'));
    await tester.pump();
    lat.text = '-9';
    lng.text = '-75';
    await tester.pump(const Duration(milliseconds: 500));
    source.first.complete(const ParcelFix(LatLng(-8, -79), 6));
    await tester.pump();
    expect(lat.text, '-9');
    expect(lng.text, '-75');
    expect(source.updates.hasListener, isFalse);
    await tester.pumpWidget(const SizedBox.shrink());
    lat.dispose();
    lng.dispose();
    await source.updates.close();
  });
}
