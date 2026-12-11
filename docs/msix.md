# Probar el paquete MSIX

El workflow `Compilar` genera `Capri.msix` como artefacto sin firmar para Partner Center. No se publica automáticamente. Activa `msix_prueba=true` solo para una prueba local: el job crea `Capri-prueba.msix` y `Capri-prueba.cer` con un certificado temporal.

En PowerShell, instala la copia de prueba así:

```powershell
Import-Certificate -FilePath .\Capri-prueba.cer -CertStoreLocation Cert:\CurrentUser\TrustedPeople
Add-AppxPackage .\Capri-prueba.msix
```

Si no se configuran `MSIX_IDENTITY_NAME`, `MSIX_PUBLISHER` y `MSIX_PUBLISHER_DISPLAY_NAME` como variables o secretos del repositorio, se usan valores `CapriTest` y el paquete queda marcado como solo prueba. La Microsoft Store firma el paquete normal al publicarlo.
