<?php
// Compartir → BuchinTravel cuando el service worker aún no está activo (primera vez):
// los archivos no se pueden guardar aquí, así que se abre la app para volver a intentarlo.
header('Location: /trips/?shared=retry', true, 303);
