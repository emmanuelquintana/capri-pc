# Maintainer: Capri contributors
pkgname=capri-bin
pkgver=1.14.11
pkgrel=1
pkgdesc='Compañera virtual animada para el escritorio'
arch=('x86_64')
url='https://github.com/emmanuelquintana/capri-pc'
license=('custom')
depends=('webkit2gtk-4.1' 'alsa-lib' 'pipewire')
optdepends=('libayatana-appindicator: icono en la bandeja, si tu sesión lo admite')
provides=('capri')
conflicts=('capri')
options=('!strip')
source=("capri-${pkgver}.AppImage::https://github.com/emmanuelquintana/capri-pc/releases/download/v${pkgver}/Capri_${pkgver}_amd64.AppImage")
sha256sums=('SKIP')

package() {
  install -Dm755 "${srcdir}/capri-${pkgver}.AppImage" "${pkgdir}/opt/capri/capri"
  install -Dm644 /dev/stdin "${pkgdir}/usr/share/applications/capri.desktop" <<'DESKTOP'
[Desktop Entry]
Name=Capri
Comment=Compañera virtual animada
Exec=/opt/capri/capri
Terminal=false
Type=Application
Categories=Utility;AudioVideo;
DESKTOP
  install -dm755 "${pkgdir}/usr/bin"
  ln -s /opt/capri/capri "${pkgdir}/usr/bin/capri"
}
