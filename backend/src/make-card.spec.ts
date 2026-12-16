import { createCanvas, loadImage } from '@napi-rs/canvas';
import { makeCard } from './make-card';

describe('makeCard', () => {
  it('places the supplied invitation QR image on the card', async () => {
    const template = createCanvas(394, 539);
    const templateContext = template.getContext('2d');
    templateContext.fillStyle = '#ffffff';
    templateContext.fillRect(0, 0, template.width, template.height);

    const qr = createCanvas(10, 10);
    const qrContext = qr.getContext('2d');
    qrContext.fillStyle = '#ff00ff';
    qrContext.fillRect(0, 0, qr.width, qr.height);

    const card = await makeCard(
      'Ahmed Mohamed',
      template.toBuffer('image/png'),
      qr.toBuffer('image/png'),
    );
    const image = await loadImage(card);
    const result = createCanvas(image.width, image.height);
    const resultContext = result.getContext('2d');
    resultContext.drawImage(image, 0, 0);

    expect(resultContext.getImageData(197, 440, 1, 1).data).toEqual(
      new Uint8ClampedArray([255, 0, 255, 255]),
    );
  });

  it('renders an oversized guest name without failing card generation', async () => {
    const template = createCanvas(394, 539);
    const qr = createCanvas(10, 10);

    await expect(
      makeCard(
        'Amina Mohamed Abdallah Mshana Kweka Mwakitalima Nyerere Mwinyi',
        template.toBuffer('image/png'),
        qr.toBuffer('image/png'),
      ),
    ).resolves.toBeInstanceOf(Buffer);
  });
});
