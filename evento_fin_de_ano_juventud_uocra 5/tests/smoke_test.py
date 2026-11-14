"""Prueba integral sin dependencias Python adicionales: python3 tests/smoke_test.py"""
import contextlib
import csv
import io
import os
import re
import socket
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import http.cookiejar
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]

def req(opener,base,path,method='GET',data=None):
    payload=urllib.parse.urlencode(data or {}).encode() if method=='POST' else None
    r=urllib.request.Request(base+path, data=payload, method=method)
    if payload is not None: r.add_header('Content-Type','application/x-www-form-urlencoded')
    try:
        with opener.open(r,timeout=3) as resp:
            return resp.status,resp.url,resp.read().decode('utf-8-sig')
    except urllib.error.HTTPError as err:
        return err.code, err.url, err.read().decode('utf-8-sig')

def token(html):
    match=re.search(r'name="csrf" value="([a-f0-9]+)"',html)
    assert match,'CSRF no presente'
    return match.group(1)

def opener(): return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

with socket.socket() as sock:
    sock.bind(('127.0.0.1',0)); port=sock.getsockname()[1]
with tempfile.TemporaryDirectory() as directory:
    env=os.environ.copy();env.update(PORT=str(port),SESSION_SECRET='test_secret_for_integration_12345678901234567890',ADMIN_PASSWORD='super_password_for_test',DB_PATH=str(Path(directory)/'test.sqlite'),COOKIE_SECURE='0')
    proc=subprocess.Popen(['node','server.js'],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    base=f'http://127.0.0.1:{port}'
    try:
        for i in range(30):
            try:
                status,_,html=req(opener(),base,'/')
                if status==200:break
            except urllib.error.URLError: time.sleep(.2)
        else: raise AssertionError('Servidor no arrancó')
        assert 'Evento fin de año' in html and 'logo.png' in html and 'Acceso para administradores' in html
        admin=opener()
        status,_,_=req(admin,base,'/admin/ingresar', 'POST',{'password':'super_password_for_test'})
        assert status==200
        status,_,page=req(admin,base,'/admin')
        assert status==200 and 'Generar claves' in page and 'Avance de asistencias' in page and 'Actualizar confirmaciones' in page
        status,_,codes=req(admin,base,'/admin/generar','POST',{'csrf':token(page),'nombres':'María Pérez\nJuan Gómez'})
        assert status==200 and 'Código personal' in codes
        rows=list(csv.reader(io.StringIO(codes)))
        code1,code2=rows[1][2],rows[2][2]
        guest1=opener()
        status,_,page=req(guest1,base,'/acceso','POST',{'codigo':code1})
        assert status==200 and 'NORMAS DEL EVENTO' in page
        status,_,page=req(guest1,base,'/normas','POST',{'csrf':token(page),'acepto':'si'})
        assert status==200 and 'Nombre y apellido' in page
        status,_,page=req(guest1,base,'/identificacion','POST',{'csrf':token(page),'nombre':'María Pérez'})
        assert status==200 and 'TU TEMA PARA EL DJ' in page and '18 de diciembre' in page and 'Rincón 555' in page
        status,_,api=req(guest1,base,'/api/asientos')
        assert status==200 and '"libres":70' in api
        status,_,page=req(guest1,base,'/confirmar','POST',{'csrf':token(page),'asiento':'1','cancion':'La canción favorita','artista':'El cantante','enlace':'','confirmo':'si'})
        assert status==200 and '¡CONFIRMACIÓN RECIBIDA!' in page and '¡Gracias por confirmar' in page and 'Rincón 555' in page
        status,_,_=req(guest1,base,'/asientos')
        assert status==200 # /asientos redirige a /, y la nueva carga es la portada
        status,_,denied=req(opener(),base,'/acceso','POST',{'codigo':code1})
        assert status==403 and 'Clave incorrecta' in denied
        guest2=opener()
        status,_,page=req(guest2,base,'/acceso','POST',{'codigo':code2})
        status,_,page=req(guest2,base,'/normas','POST',{'csrf':token(page),'acepto':'si'})
        status,_,page=req(guest2,base,'/identificacion','POST',{'csrf':token(page),'nombre':'Juan Gómez'})
        status,_,api=req(guest2,base,'/api/asientos')
        assert 'María Pérez' in api
        status,_,conflict=req(guest2,base,'/confirmar','POST',{'csrf':token(page),'asiento':'1','cancion':'Otra canción','artista':'Otra banda','confirmo':'si'})
        assert status==409 and 'ocupado' in conflict
        status,_,page=req(guest2,base,'/asientos')
        status,_,page=req(guest2,base,'/confirmar','POST',{'csrf':token(page),'asiento':'11','cancion':'Otra canción','artista':'Otra banda','confirmo':'si'})
        assert status==200 and 'Tu asiento' in page
        status,_,csv_text=req(admin,base,'/admin/exportar')
        assert status==200 and 'María Pérez' in csv_text and 'Juan Gómez' in csv_text
        status,_,admin_page=req(admin,base,'/admin')
        assert status==200 and '2 / 70' in admin_page and '3% confirmado' in admin_page and 'Mesa 1' in admin_page and 'Mesa 2' in admin_page
        status,_,_=req(admin,base,'/admin/cancelar','POST',{'csrf':token(admin_page),'id':'1'})
        status,_,admin_page=req(admin,base,'/admin')
        assert '1 / 70' in admin_page
        status,_,denied=req(opener(),base,'/acceso','POST',{'codigo':code1})
        assert status==403
        status,_,denied=req(opener(),base,'/admin/ingresar', 'POST',{'password':'contraseña equivocada'})
        assert status==403 and 'incorrecta' in denied
        print('PRUEBAS OK: acceso, normas, nombres, planos, reservas únicas, canciones, bloqueos, exportación, cancelación y revocación de claves.')
    finally:
        proc.terminate()
        try:proc.wait(timeout=3)
        except subprocess.TimeoutExpired:proc.kill()
