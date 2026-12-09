# Capri en Arch, Manjaro y CachyOS

El repositorio incluye un `PKGBUILD` listo para revisar y subir al AUR cuando Emma lo decida. No se publica automáticamente en AUR.

## Instalar desde el paquete

Descarga el `.AppImage` de Capri desde la versión correspondiente y ejecuta:

```bash
makepkg -si
```

El paquete instala Capri en `/opt/capri/capri`, crea el lanzador del menú y un comando `capri` en `PATH`. Requiere `webkit2gtk-4.1`, ALSA y PipeWire; `libayatana-appindicator` es opcional para el icono de bandeja.

Para probar el paquete sin subirlo a AUR:

```bash
makepkg --syncdeps --install
```

El workflow `Probar paquete Arch` compila el `PKGBUILD` dentro de `archlinux:latest` en cada cambio relevante. El AppImage de la versión debe existir en GitHub Releases; el hash queda pendiente de fijarse al publicar cada versión.
