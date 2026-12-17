import 'dart:io';
import 'dart:typed_data';
import 'package:agrocic_mobile/core/field_images.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test(
    'Photos persist by object across signed links, isolated per account',
    () async {
      final directory = await Directory.systemTemp.createTemp(
        'agrocic-images-',
      );
      addTearDown(() => directory.delete(recursive: true));
      const path =
          'https://example.test/storage/v1/object/sign/guides/cover.webp';
      int calls = 0;
      FieldImages open(String actor) => FieldImages(
        actor,
        directory: directory,
        fetch: (_) async => Uint8List.fromList([++calls]),
      );
      final first = open('one');
      await Future.wait([
        first.warm(['$path?token=old']),
        first.bytes('$path?token=new'),
      ]);
      expect(calls, 1);
      expect(
        FieldPhoto(first, '$path?token=old'),
        FieldPhoto(first, '$path?token=new'),
      );
      await first.close();
      final second = open('one');
      expect(await second.bytes('$path?token=changed'), [1]);
      final other = open('two');
      expect(await other.bytes('$path?token=changed'), [2]);
      await second.close(purge: true);
      final third = open('one');
      expect(await third.bytes('$path?token=changed'), [3]);
      expect(await other.bytes('$path?token=changed'), [2]);
      await other.close();
      await third.close();
    },
  );
}
