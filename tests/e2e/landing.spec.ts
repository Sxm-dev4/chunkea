import AxeBuilder from '@axe-core/playwright';
import { addCharms, expect, openedUrls, test } from './fixtures';

test.describe('Landing', () => {
  test('carga con SEO básico y sin errores', async ({ page, problems }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/Chunkea/);
    await expect(page.locator('h1')).toHaveText('TU ESTILO, TU IDEA, TU CHUNKEA');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /^https:\/\//);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /og-image\.png$/);
    await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);
    const jsonLd = await page.locator('script[type="application/ld+json"]').textContent();
    expect(() => JSON.parse(jsonLd ?? '')).not.toThrow();
    expect(problems.list).toEqual([]);
  });

  test('no tiene scroll horizontal', async ({ page }) => {
    await page.goto('/');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('la portada muestra el acceso al armador en la primera pantalla', async ({ page, isMobile }) => {
    await page.setViewportSize(isMobile ? { width: 375, height: 667 } : { width: 1024, height: 768 });
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.hero-ctas .btn-primary')).toBeInViewport({ ratio: 1 });
  });

  test('no tiene problemas de accesibilidad graves', async ({ page }) => {
    test.slow(); // axe analiza toda la página: puede tardar si la máquina está ocupada
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  });

  test('el carrusel cubre todo el ancho sin huecos', async ({ page }) => {
    await page.goto('/');
    const track = page.locator('.marquee-track.ready');
    await expect(track).toBeVisible();
    const { groupWidth, trackWidth, viewport } = await track.evaluate((el) => ({
      groupWidth: el.querySelector('.marquee-group')?.getBoundingClientRect().width ?? 0,
      trackWidth: el.scrollWidth,
      viewport: window.innerWidth,
    }));
    expect(trackWidth - groupWidth).toBeGreaterThanOrEqual(viewport);
  });

  test('las reseñas sólo se muestran cuando hay reseñas', async ({ page }) => {
    await page.goto('/');
    const section = page.locator('#resenas');
    await expect(section.getByRole('heading', { name: /Fotos de clientes|Ideas para tu forro/ })).toHaveCount(
      0,
    );
    const cards = await section.locator('.review').count();
    if (cards === 0) await expect(section).toBeHidden();
    else await expect(section).toBeVisible();
  });

  test('usa los logos oficiales: el nombre completo arriba y en el pie', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.header .logo svg use')).toHaveAttribute('href', '#logo-chunkea');
    const box = await page.locator('.header .logo-header').boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(40);
    await expect(page.locator('.footer .logo svg use')).toHaveAttribute('href', '#logo-chunkea-lets-fun');
  });
});

test.describe('Armador', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.locator('#arma').scrollIntoViewIfNeeded();
  });

  test('cuenta los chunks y actualiza el resumen', async ({ page }) => {
    await addCharms(page, ['plata-osito', 'plata-cereza', 'plata-osito']);
    await expect(page.locator('#countNow')).toHaveText('3');
    await expect(page.locator('[data-id="plata-osito"] .pick-count')).toHaveText('2');
    await expect(page.locator('#sumSub')).toHaveText('3 chunks');
    await page.locator('[data-remove="plata-osito"]').dispatchEvent('click');
    await expect(page.locator('#countNow')).toHaveText('2');
  });

  test('pide el modelo antes de abrir WhatsApp', async ({ page }) => {
    await addCharms(page, ['plata-osito']);
    await page.locator('#btnOrder').click();
    await expect(page.locator('#toast')).toContainText('celular');
    await expect(page.locator('#phone')).toBeFocused();
    expect(await openedUrls(page)).toEqual([]);
  });

  test('abre WhatsApp con el diseño en el mensaje', async ({ page }) => {
    await addCharms(page, ['plata-osito', 'plata-cereza', 'plata-osito']);
    await page.locator('#phone').selectOption('iphone-15');
    await page.locator('#btnOrder').click();
    await expect.poll(() => openedUrls(page)).toHaveLength(1);
    const [url] = await openedUrls(page);
    expect(url).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
    const text = decodeURIComponent(url?.split('text=')[1] ?? '');
    expect(text).toContain('*Celular:* iPhone 15');
    expect(text).toContain('• Osito (plateado, pequeño) x2');
    expect(text).toContain('*Total:* $55.000');
  });

  test('un iPhone define el tamaño, el precio y la foto del forro', async ({ page }) => {
    await page.locator('#phone').selectOption('iphone-16-pro-max');
    await expect(page.locator('#phoneInfo')).toContainText('$60.000');
    await expect(page.locator('#sizeArea')).toBeHidden();
    await expect(page.locator('#modelField')).toBeHidden();
    await expect(page.locator('#deviceArt img')).toHaveAttribute('src', /iphone-16-pro-max/);
    await expect(page.locator('#deviceArt img')).toHaveAttribute('alt', /iPhone 16 Pro Max/);

    await page.locator('#phone').selectOption('iphone-11');
    await expect(page.locator('#phoneInfo')).toContainText('$55.000');
    await expect(page.locator('#countMax')).toHaveText('9');
    await expect(page.locator('#deviceArt img')).toHaveAttribute('src', /iphone-11/);
  });

  test('las fotos de los forros cargan sin errores', async ({ page, problems }) => {
    await page.locator('#phone').selectOption('iphone-17-pro');
    const image = page.locator('#deviceArt img');
    await expect(image).toHaveAttribute('src', /iphone-17-pro/);
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    expect(problems.list).toEqual([]);
  });

  test('con otra marca se escribe el modelo y se elige el tamaño', async ({ page }) => {
    await addCharms(page, ['plata-osito']);
    await page.locator('#phone').selectOption('otro');
    await expect(page.locator('#sizeArea')).toBeVisible();
    await page.locator('#btnOrder').click();
    await expect(page.locator('#model')).toBeFocused();
    await page.locator('#model').fill('Galaxy S24');
    await page.locator('[data-size="pequeno"]').click();
    await page.locator('#btnOrder').click();
    await expect.poll(() => openedUrls(page)).toHaveLength(1);
    const [url] = await openedUrls(page);
    const text = decodeURIComponent(url?.split('text=')[1] ?? '');
    expect(text).toContain('*Celular:* Galaxy S24');
    expect(text).toContain('*Total:* $55.000');
  });

  test('al cambiar a pequeño deja elegir qué quitar y permite deshacer', async ({ page }) => {
    await page.locator('#btnRandom').dispatchEvent('click');
    await expect(page.locator('#countNow')).toHaveText('13');
    await page.locator('[data-size="pequeno"]').click();
    await expect(page.locator('#confirmAction')).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(page.locator('#countNow')).toHaveText('13');
    await page.locator('[data-size="pequeno"]').click();
    for (let i = 0; i < 4; i++) await page.locator('.remove-options button').nth(i).click();
    await page.locator('#confirmAction').click();
    await expect(page.locator('#countNow')).toHaveText('9');
    await expect(page.locator('#countMax')).toHaveText('9');
    await expect(page.locator('#toast')).toContainText('Quitamos 4');
    await expect(page.locator('#sumPrice')).toHaveText('$55.000');
    await page.locator('#btnUndo').click();
    await expect(page.locator('#countNow')).toHaveText('13');
  });

  test('comparte la composición por WhatsApp y guarda una imagen', async ({ page }) => {
    await page.locator('#phone').selectOption('iphone-15');
    await page.locator('[data-combo="0"]').dispatchEvent('click');
    await page.locator('#btnOrder').dispatchEvent('click');
    await expect.poll(() => openedUrls(page)).toHaveLength(1);
    const message = new URL((await openedUrls(page))[0]!).searchParams.get('text');
    const url = message?.split('\n').find((line) => line.includes('#diseno='));
    expect(url).toBeTruthy();
    await page.locator('#btnClear').click();
    await expect(page.locator('#confirmTitle')).toHaveText('¿Vaciar el forro?');
    await page.locator('#confirmAction').click();
    await expect(page.locator('#countNow')).toHaveText('0');
    await page.goto(url!);
    await page.locator('#confirmAction').click();
    await expect(page.locator('#countNow')).toHaveText('9');
    const pending = page.waitForEvent('download');
    await page.locator('#downloadDesign').dispatchEvent('click');
    const file = await pending;
    expect(file.suggestedFilename()).toBe('mi-chunkea.png');
    expect(await file.failure()).toBeNull();
  });

  test('busca sin tildes y combina los filtros', async ({ page }) => {
    await page.locator('#topic').selectOption('nuevos');
    await expect(page.locator('.pick-wrap:not([hidden])')).toHaveCount(18);
    await page.locator('#search').fill('corazon');
    await expect(page.locator('.pick-wrap:not([hidden])')).toHaveCount(2);
    await page.locator('#search').fill('ninguno');
    await expect(page.locator('#results')).toHaveText('Sin resultados');
    await page.locator('#resetFilters').dispatchEvent('click');
    await expect(page.locator('#search')).toHaveValue('');
    await expect(page.locator('#topic')).toHaveValue('');
  });

  test('filtra el catálogo por categoría', async ({ page }) => {
    await page.locator('.filter[data-cat="dorados"]').dispatchEvent('click');
    await expect(page.locator('.filter[data-cat="dorados"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.pick-wrap:not([hidden])')).toHaveCount(48);
    await expect(page.locator('.pick-wrap:not([hidden])[data-cat="dorados"]')).toHaveCount(48);
  });

  test('los filtros caben sin desplazamiento lateral', async ({ page, isMobile }) => {
    await page.evaluate(() => document.fonts.ready);
    for (const width of isMobile ? [320, 360, 390, 430] : [900, 1024, 1366]) {
      await page.setViewportSize({ width, height: 768 });
      const overflow = await page
        .locator('.filters')
        .evaluateAll((groups) => groups.map((group) => group.scrollWidth - group.clientWidth));
      expect(overflow, `Filtros a ${width}px`).toEqual([0, 0]);
    }
  });

  test('en móvil la barra de pedido deja paso al resumen y vuelve al subir', async ({ page, isMobile }) => {
    test.skip(!isMobile);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const bar = page.locator('#orderBar');
    const filters = page.locator('.filters').first();
    await filters.scrollIntoViewIfNeeded();
    await expect(bar).toBeInViewport();
    await page.locator('#summary').scrollIntoViewIfNeeded();
    await expect(bar).not.toBeInViewport();
    await expect(bar).toHaveAttribute('inert', '');
    await expect(page.locator('#btnOrder')).toBeInViewport({ ratio: 1 });
    await filters.scrollIntoViewIfNeeded();
    await expect(bar).toBeInViewport();
    await expect(bar).not.toHaveAttribute('inert');
  });

  test('recuerda el diseño al recargar', async ({ page }) => {
    await addCharms(page, ['plata-osito', 'plata-hongo']);
    await page.locator('#phone').selectOption('otro');
    await page.locator('#model').fill('Galaxy S24');
    await page.reload();
    await expect(page.locator('#countNow')).toHaveText('2');
    await expect(page.locator('#phone')).toHaveValue('otro');
    await expect(page.locator('#model')).toHaveValue('Galaxy S24');
  });

  test('carga un combo de Inspírate', async ({ page }) => {
    await expect(page.locator('#inspoGrid .inspo-card')).toHaveCount(4);
    await expect(page.locator('#comboChips')).toHaveCount(0);
    // cada tarjeta muestra la foto real del forro
    const photos = page.locator('#inspoGrid .inspo-photo');
    await expect(photos).toHaveCount(4);
    for (const src of await photos.evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).src)))
      expect(src).toMatch(/combo-.+\.webp$/);
    await page.locator('[data-combo="2"]').dispatchEvent('click');
    await expect(page.locator('#countNow')).toHaveText('9');
    await expect(page.locator('[data-size="grande"]')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#toast')).toContainText('Dulce');
  });
});

test.describe('Tamaño de los chunks', () => {
  test('filtra el catálogo por chunks grandes y pequeños', async ({ page }) => {
    await page.goto('/');
    const visible = (size: string) => page.locator(`.pick-wrap[data-chunk-size="${size}"]:not([hidden])`);
    await page.locator('[data-chunk-size="pequeno"].filter').dispatchEvent('click');
    await expect(visible('grande')).toHaveCount(0);
    expect(await visible('pequeno').count()).toBeGreaterThan(0);
    await page.locator('[data-chunk-size="grande"].filter').dispatchEvent('click');
    await expect(visible('pequeno')).toHaveCount(0);
    await page.locator('[data-chunk-size="todos"].filter').dispatchEvent('click');
    expect(await visible('pequeno').count()).toBeGreaterThan(0);
    expect(await visible('grande').count()).toBeGreaterThan(0);
  });
});

test.describe('Girar y límite de grandes', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('toca un chunk para girarlo o quitarlo', async ({ page }) => {
    await addCharms(page, ['plata-osito']);
    const charm = page.locator('#charmLayer .charm').first();
    await charm.scrollIntoViewIfNeeded();
    await charm.click();
    const tools = page.locator('#charmTools');
    await expect(tools).toBeVisible();
    await expect(charm).toHaveAttribute('aria-pressed', 'true');

    const angle = () =>
      page.evaluate(
        () =>
          (JSON.parse(localStorage.getItem('chunkea-diseno-v1') ?? '{}') as { charms: { r: number }[] })
            .charms[0]?.r,
      );
    const before = (await angle()) ?? 0;
    await tools.locator('[data-rotate="1"]').click();
    await expect.poll(angle).toBe(before + 15);
    await tools.locator('[data-rotate="-1"]').click();
    await tools.locator('[data-rotate="-1"]').click();
    await expect.poll(angle).toBe(before - 15);

    await tools.locator('[data-charm-remove]').click();
    await expect(page.locator('#countNow')).toHaveText('0');
    await expect(tools).toBeHidden();
  });

  test('no deja poner más de 3 chunks grandes', async ({ page }) => {
    await addCharms(page, ['plata-corazon-puas', 'plata-corazon-destello', 'plata-espejo']);
    await expect(page.locator('#bigCount')).toHaveText('3/3 grandes');
    await page.locator('[data-add="plata-avion"]').dispatchEvent('click');
    await expect(page.locator('#countNow')).toHaveText('3');
    await expect(page.locator('#toast')).toContainText('Máximo 3 chunks grandes');
    // los pequeños sí entran
    await page.locator('[data-add="plata-osito"]').dispatchEvent('click');
    await expect(page.locator('#countNow')).toHaveText('4');
  });
});
