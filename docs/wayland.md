# Capri en Wayland

La compilación Linux de Capri no impone `GDK_BACKEND=x11`: GTK y WebKit eligen la sesión Wayland o X11 que ya usa el escritorio. La app conserva el personaje, chat, audio, música, ajustes y actualizaciones.

Wayland protege deliberadamente la enumeración y el movimiento de ventanas. En una sesión Wayland pura pueden no estar disponibles la lista de ventanas, «mostrar escritorio», colocar otra app a media pantalla y el clic a través del overlay. Capri deja esas acciones sin efecto y continúa abierta. La bandeja Linux también es opcional (`CAPRI_TRAY=1`) porque depende del host de indicadores del escritorio.

En escritorios que ofrecen XWayland, habilitarlo recupera esas funciones heredadas. No se fuerza X11 ni se añaden APIs privadas o dependencias de `layer-shell`, cuya disponibilidad y permisos cambian entre GNOME, KDE y otros escritorios.

## Prueba local

Desde Actions, ejecuta `Compilar` con `rama=codex/linux-wayland` y `publicar=false`. El job Linux genera los artefactos `.AppImage` y `.deb`; no crea ningún release. Para probar la sesión seleccionada:

```sh
echo "$XDG_SESSION_TYPE" # debe indicar wayland o x11
./Capri_*.AppImage
```

La compilación CI comprueba el código y empaqueta ambos formatos, pero no sustituye una prueba física en GNOME/KDE Wayland. No se ha afirmado compatibilidad de clic a través, bandeja ni control de ventanas sin probar el escritorio concreto.
