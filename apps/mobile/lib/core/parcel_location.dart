import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';

class ParcelFix {
  const ParcelFix(this.point, this.accuracy);
  final LatLng point;
  final double accuracy;
}

LatLng? parseParcelPoint(String latitude, String longitude) {
  final lat = double.tryParse(latitude.trim().replaceAll(',', '.'));
  final lng = double.tryParse(longitude.trim().replaceAll(',', '.'));
  if (lat == null ||
      lng == null ||
      !lat.isFinite ||
      !lng.isFinite ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180) {
    return null;
  }
  return LatLng(lat, lng);
}

abstract class ParcelLocationSource {
  Future<ParcelFix> locate();
  Stream<ParcelFix> watch();
}

class DeviceParcelLocationSource implements ParcelLocationSource {
  const DeviceParcelLocationSource();
  @override
  Future<ParcelFix> locate() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      throw Exception(
        'Activa la ubicación del teléfono o coloca el punto manualmente.',
      );
    }
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.deniedForever) {
      throw Exception(
        'El permiso de ubicación está bloqueado. Puedes habilitarlo en Ajustes o escribir las coordenadas.',
      );
    }
    if (permission == LocationPermission.denied) {
      throw Exception(
        'No autorizaste la ubicación. Puedes tocar el mapa o escribir las coordenadas sin ese permiso.',
      );
    }
    final position = await Geolocator.getCurrentPosition(
      locationSettings: const LocationSettings(
        accuracy: LocationAccuracy.high,
        timeLimit: Duration(seconds: 20),
      ),
    );
    return ParcelFix(
      LatLng(position.latitude, position.longitude),
      position.accuracy,
    );
  }

  @override
  Stream<ParcelFix> watch() => Geolocator.getPositionStream(
    locationSettings: const LocationSettings(
      accuracy: LocationAccuracy.high,
      distanceFilter: 3,
    ),
  ).map(
    (position) => ParcelFix(
      LatLng(position.latitude, position.longitude),
      position.accuracy,
    ),
  );
}
