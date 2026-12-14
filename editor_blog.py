#!/usr/bin/env python3
"""Editor local do blog. Rascunhos e originais de fotos nunca são copiados por padrão."""
import datetime
import html
import json
import re
import unicodedata
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import webbrowser

from blog_editorial import CATEGORIES, load_posts, markdown
from gerar_seo import ARTICLES, changes as seo_changes

FIELDS=('title','description','category','date','image','alt','credit','caption')

def slugify(title):
    value=unicodedata.normalize('NFKD',title).encode('ascii','ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+','-',value).strip('-')[:85].rstrip('-') or 'artigo'

def safe_gallery(base, path):
    """Only a regular image inside the public gallery can be reused."""
    base=Path(base).resolve()
    file=Path(path).resolve(strict=True)
    root=base/'galeria'
    if not file.is_file() or not file.is_relative_to(root):
        raise ValueError('Selecione uma fotografia dentro da galeria pública.')
    rel=file.relative_to(base).as_posix()
    if not re.fullmatch(r'galeria/[A-Za-z0-9._/-]+\.(?:webp|png|jpe?g)',rel,re.I) or '..' in rel:
        raise ValueError('Nome ou formato de fotografia inválido.')
    return '/'+rel

def post_text(fields,body):
    clean={k:str(fields.get(k,'')).strip() for k in FIELDS}
    if any('\n' in v or '\r' in v or '\x00' in v for v in clean.values()):
        raise ValueError('Título, resumo e metadados devem ocupar uma única linha.')
    if not clean['title'] or not clean['description'] or not body.strip():
        raise ValueError('Preencha título, resumo e texto.')
    if clean['category'] not in CATEGORIES:
        raise ValueError('Escolha uma categoria.')
    date=datetime.date.fromisoformat(clean['date'])
    if date>datetime.date.today():
        raise ValueError('O blog não agenda publicações futuras. Escolha hoje ou uma data anterior.')
    clean['date']=date.isoformat()
    if clean['image'] and (not clean['alt'] or not clean['credit']):
        raise ValueError('Informe a descrição da fotografia e o crédito.')
    if not clean['image']:
        for k in ('alt','credit','caption'):clean[k]=''
    return '---\n'+'\n'.join(k+': '+clean[k] for k in FIELDS if clean[k])+'\n---\n'+body.strip()+'\n'

def parse_source(path):
    text=path.read_text(encoding='utf-8-sig')
    if not text.startswith('---\n'):raise ValueError('Cabeçalho do artigo inválido.')
    head,body=text[4:].split('\n---\n',1)
    fields={k:v.strip() for k,_,v in (line.partition(':') for line in head.splitlines())}
    return fields,body

def prepare_post(base, fields, body, edit='', new_photo=''):
    """Generate all outputs in memory; don't write any file until confirmed."""
    base=Path(base).resolve()
    directory=base/'blog/posts'
    fields=dict(fields)
    ident=edit or slugify(fields.get('title',''))
    if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*',ident) or ident=='index':
        raise ValueError('Endereço de artigo inválido.')
    target=directory/(ident+'.md')
    if edit and not target.is_file():raise ValueError('O artigo original não existe.')
    if not edit and (target.exists() or (base/'blog'/ident).exists()):
        n=2;stem=ident
        while (directory/(stem+'-'+str(n)+'.md')).exists() or (base/'blog'/(stem+'-'+str(n))).exists():n+=1
        ident=stem+'-'+str(n);target=directory/(ident+'.md')
    changes={}
    if new_photo:
        from PIL import Image, ImageOps
        filename=ident+'.webp';image_dir=base/'galeria/blog';n=2
        while (image_dir/filename).exists():
            filename=ident+'-'+str(n)+'.webp';n+=1
        with Image.open(new_photo) as im:
            im=ImageOps.exif_transpose(im).convert('RGB')
            im.thumbnail((1600,1600))
            buf=BytesIO()
            # New pixel-only image: no EXIF, GPS, IPTC or original file copied.
            im.save(buf,format='WEBP',quality=85,method=4)
        changes[image_dir/filename]=buf.getvalue()
        fields['image']='/galeria/blog/'+filename
    elif fields.get('image'):
        image=fields['image']
        if not image.startswith('/galeria/'):raise ValueError('Fotografia fora da galeria.')
        fields['image']=safe_gallery(base,base/image.lstrip('/'))
    source=post_text(fields,body)
    overlay={target.name:source}
    # Validate the new source against all already-published articles before writing.
    load_posts(base,ARTICLES,overlay)
    db=json.loads((base/'data/catalogo-publico.json').read_text(encoding='utf-8'))
    gallery=json.loads((base/'galeria/indice.json').read_text(encoding='utf-8'))
    bio=(base/'biografias.md').read_text(encoding='utf-8')
    changes.update(seo_changes(db,bio,gallery,base,post_overrides=overlay))
    if not target.exists() or target.read_bytes()!=source.encode('utf-8'):
        changes[target]=source.encode('utf-8')
    return changes,'https://endogamiabarbalhense.com.br/blog/'+ident+'/'

def open_editor(root,base,on_prepare):
    import tkinter as tk
    from tkinter import ttk,filedialog,messagebox
    base=Path(base).resolve()
    win=tk.Toplevel(root);win.title('Entre gerações · Editor do blog')
    win.geometry('960x750');win.minsize(690,560);win.transient(root);win.grab_set()
    preview_dir=TemporaryDirectory(prefix='eb-blog-preview-')
    state={'edit':'','new_photo':''}
    values={k:tk.StringVar(value='') for k in FIELDS}
    values['category'].set(CATEGORIES[0]);values['date'].set(datetime.date.today().isoformat())
    choice=tk.StringVar(value='');photo_label=tk.StringVar(value='Sem fotografia')
    wrap=ttk.Frame(win,padding=14);wrap.pack(fill='both',expand=True)
    wrap.columnconfigure(1,weight=1);wrap.rowconfigure(8,weight=1)
    ttk.Label(wrap,text='Entre gerações',font=('TkDefaultFont',19,'bold')).grid(row=0,column=0,columnspan=3,sticky='w')
    ttk.Label(wrap,text='Escreva, revise e prepare seu artigo. O envio ao site é confirmado na janela principal.').grid(row=1,column=0,columnspan=3,sticky='w',pady=(0,8))
    posts=sorted((base/'blog/posts').glob('*.md'))
    post_map={p.stem:p for p in posts}
    ttk.Label(wrap,text='Artigo publicado').grid(row=2,column=0,sticky='w')
    chooser=ttk.Combobox(wrap,textvariable=choice,values=['']+list(post_map),state='readonly')
    chooser.grid(row=2,column=1,sticky='ew',padx=7)
    def put(fields,body,edit='',new_photo=''):
        state.update(edit=edit,new_photo=new_photo)
        for k in FIELDS:values[k].set(fields.get(k,''))
        if not values['category'].get():values['category'].set(CATEGORIES[0])
        if not values['date'].get():values['date'].set(datetime.date.today().isoformat())
        editor.delete('1.0','end');editor.insert('1.0',body)
        photo_label.set(new_photo or values['image'].get() or 'Sem fotografia')
        choice.set(edit)
    def load():
        try:
            key=choice.get()
            if key not in post_map:return
            if not messagebox.askyesno('Carregar artigo','Substituir o texto atualmente no editor?',parent=win):return
            fields,body=parse_source(post_map[key]);put(fields,body,key)
        except Exception as exc:messagebox.showerror('Não foi possível abrir',str(exc),parent=win)
    ttk.Button(wrap,text='Carregar',command=load).grid(row=2,column=2,sticky='ew')
    def field(row,label,key):
        ttk.Label(wrap,text=label).grid(row=row,column=0,sticky='w',pady=3)
        ttk.Entry(wrap,textvariable=values[key]).grid(row=row,column=1,columnspan=2,sticky='ew',padx=(7,0))
    field(3,'Título','title');field(4,'Resumo / chamada','description')
    ttk.Label(wrap,text='Categoria e data').grid(row=5,column=0,sticky='w')
    ttk.Combobox(wrap,textvariable=values['category'],values=CATEGORIES,state='readonly').grid(row=5,column=1,sticky='ew',padx=7)
    ttk.Entry(wrap,textvariable=values['date'],width=13).grid(row=5,column=2,sticky='ew')
    ttk.Label(wrap,text='Data: AAAA-MM-DD. Use ## para subtítulos, linhas em branco entre parágrafos e - para listas.').grid(row=6,column=0,columnspan=3,sticky='w',pady=5)
    toolbar=ttk.Frame(wrap);toolbar.grid(row=7,column=0,columnspan=3,sticky='ew')
    text_frame=ttk.Frame(wrap);text_frame.grid(row=8,column=0,columnspan=3,sticky='nsew',pady=(4,8))
    scroll=ttk.Scrollbar(text_frame);scroll.pack(side='right',fill='y')
    editor=tk.Text(text_frame,wrap='word',undo=True,yscrollcommand=scroll.set,font=('TkDefaultFont',12),height=8)
    editor.pack(side='left',fill='both',expand=True);scroll.config(command=editor.yview)
    def insert(text):editor.insert('insert',text);editor.focus_set()
    ttk.Button(toolbar,text='Subtítulo',command=lambda:insert('\n\n## ')).pack(side='left')
    ttk.Button(toolbar,text='Lista',command=lambda:insert('\n\n- ')).pack(side='left',padx=4)
    ttk.Button(toolbar,text='Link',command=lambda:insert('[texto](https://)')).pack(side='left')
    def reset():
        if messagebox.askyesno('Novo artigo','Limpar o editor? Salve o rascunho primeiro se necessário.',parent=win):put({},'')
    ttk.Button(toolbar,text='Novo artigo',command=reset).pack(side='right')
    ttk.Label(wrap,text='Fotografia opcional').grid(row=9,column=0,sticky='w')
    image_row=ttk.Frame(wrap);image_row.grid(row=9,column=1,columnspan=2,sticky='ew',padx=(7,0))
    def select_photo(reuse=False):
        path=filedialog.askopenfilename(parent=win,initialdir=str(base/'galeria') if reuse else str(base.parent),filetypes=[('Imagens','*.jpg *.jpeg *.png *.webp *.avif'),('Todos','*')])
        if not path:return
        try:
            if reuse:
                values['image'].set(safe_gallery(base,path));state['new_photo']=''
            else:
                state['new_photo']=path;values['image'].set('')
            photo_label.set(path)
        except Exception as exc:messagebox.showerror('Imagem inválida',str(exc),parent=win)
    def remove_photo():
        state['new_photo']='';values['image'].set('');photo_label.set('Sem fotografia')
    ttk.Button(image_row,text='Usar da galeria',command=lambda:select_photo(True)).pack(side='left')
    ttk.Button(image_row,text='Nova foto',command=select_photo).pack(side='left',padx=5)
    ttk.Button(image_row,text='Remover',command=remove_photo).pack(side='left')
    ttk.Label(wrap,textvariable=photo_label,wraplength=650).grid(row=10,column=1,columnspan=2,sticky='w',padx=7)
    field(11,'Descrição da imagem','alt');field(12,'Crédito / acervo','credit');field(13,'Legenda','caption')
    def collect():return {k:v.get() for k,v in values.items()},editor.get('1.0','end-1c')
    def private_draft_path(name):
        p=Path(name).expanduser().resolve()
        if p.is_relative_to(base):raise ValueError('Rascunhos devem ficar fora do repositório público.')
        return p
    def save_draft():
        path=filedialog.asksaveasfilename(parent=win,initialdir=str(base.parent),defaultextension='.json',filetypes=[('Rascunho do blog','*.json')])
        if not path:return
        try:
            f,b=collect();p=private_draft_path(path)
            p.write_text(json.dumps(dict(fields=f,body=b,**state),ensure_ascii=False,indent=2),encoding='utf-8')
            messagebox.showinfo('Rascunho salvo','Arquivo privado salvo fora do repositório.',parent=win)
        except Exception as exc:messagebox.showerror('Erro no rascunho',str(exc),parent=win)
    def load_draft():
        path=filedialog.askopenfilename(parent=win,initialdir=str(base.parent),filetypes=[('Rascunho do blog','*.json')])
        if not path:return
        try:
            data=json.loads(private_draft_path(path).read_text(encoding='utf-8'))
            if messagebox.askyesno('Abrir rascunho','Substituir o texto atual?',parent=win):
                put(data['fields'],data['body'],data.get('edit',''),data.get('new_photo',''))
        except Exception as exc:messagebox.showerror('Erro no rascunho',str(exc),parent=win)
    def preview():
        try:
            f,b=collect();e=html.escape
            src=state['new_photo'] or (str(base/f['image'].lstrip('/')) if f['image'] else '')
            figure=''
            if src:
                # Use a local, re-encoded thumbnail, not a public URL.
                from PIL import Image,ImageOps
                img=Path(preview_dir.name)/'photo.png'
                with Image.open(src) as original:
                    im=ImageOps.exif_transpose(original).convert('RGB');im.thumbnail((1000,1000));im.save(img)
                figure='<figure><img src="photo.png" alt="'+e(f['alt'],quote=True)+'"><figcaption>'+e(f['caption'])+' · '+e(f['credit'])+'</figcaption></figure>'
            page=Path(preview_dir.name)/'preview.html'
            page.write_text('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src file:"><title>Prévia privada</title><style>body{background:#fdfbf6;color:#263831;font:20px/1.8 Georgia,serif;margin:32px auto;padding:0 20px;max-width:720px}h1{font-size:clamp(34px,6vw,58px);line-height:1.1;font-weight:400}small,figcaption{font:14px/1.5 system-ui;color:#53635b}img{max-width:100%;height:auto}figure{margin:24px 0}a{color:#286859}</style><small>PRÉVIA LOCAL · NÃO PUBLICADA · '+e(f['category'])+' · '+e(f['date'])+'</small><h1>'+e(f['title'])+'</h1><p>'+e(f['description'])+'</p>'+figure+markdown(b)+'</html>',encoding='utf-8')
            webbrowser.open(page.as_uri())
        except Exception as exc:messagebox.showerror('Não foi possível visualizar',str(exc),parent=win)
    def prepare():
        try:
            f,b=collect()
            if not messagebox.askyesno('Revisão de privacidade','Confirma que o texto, os nomes, os documentos e a fotografia têm autorização para publicação pública? Não inclua dados de pessoas vivas sem autorização.',parent=win):return
            changes,url=prepare_post(base,f,b,state['edit'],state['new_photo'])
            if not changes:messagebox.showinfo('Sem alterações','O artigo já corresponde ao conteúdo publicado.',parent=win);return
            if not messagebox.askyesno('Preparar publicação','Serão preparados '+str(len(changes))+' arquivos públicos.\n\n'+url+'\n\nContinuar?',parent=win):return
            on_prepare(changes,url)
            close()
        except Exception as exc:messagebox.showerror('Não foi possível preparar',str(exc),parent=win)
    def close():
        preview_dir.cleanup();win.destroy()
    def request_close():
        if messagebox.askyesno('Fechar editor','Fechar o editor? Alterações não salvas em rascunho serão perdidas.',parent=win):close()
    buttons=ttk.Frame(wrap);buttons.grid(row=14,column=0,columnspan=3,sticky='ew',pady=(12,0))
    ttk.Button(buttons,text='Salvar rascunho',command=save_draft).pack(side='left')
    ttk.Button(buttons,text='Abrir rascunho',command=load_draft).pack(side='left',padx=5)
    ttk.Button(buttons,text='Pré-visualizar',command=preview).pack(side='left',padx=5)
    ttk.Button(buttons,text='Preparar postagem',command=prepare).pack(side='right')
    win.protocol('WM_DELETE_WINDOW',request_close)
