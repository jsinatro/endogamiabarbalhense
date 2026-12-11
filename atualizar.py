#!/usr/bin/env python3
"""Atualizador local do Endogamia: GEDCOM privado, Markdown e fotos.
Execute na raiz de uma cópia Git do repositório oficial.
O GEDCOM bruto nunca é copiado ao repositório.
"""
import json
import re
import subprocess
import unicodedata
from pathlib import Path
from tempfile import TemporaryDirectory
from gerar_catalogo import build, PublicIdentityError

BASE=Path(__file__).resolve().parent
DATA=BASE/'data/catalogo-publico.json'
BIO=BASE/'biografias.md'
GALLERY=BASE/'galeria'
INDEX=GALLERY/'indice.json'
HEADER=re.compile(r'^##[ \t]+ID:[ \t]*(\S+)[ \t]*$',re.M|re.I)

def read_json(path,default):
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else default

def upsert_bio(text,ident,body):
    body=body.strip()
    if HEADER.search(body):
        raise ValueError('A biografia não pode conter outro título ## ID:. Use ### nos subtítulos.')
    headings=list(HEADER.finditer(text))
    for i,m in enumerate(headings):
        if m[1]==ident:
            end=headings[i+1].start() if i+1<len(headings) else len(text)
            return text[:m.start()]+f'## ID: {ident}\n\n{body}\n\n'+text[end:]
    return text.rstrip()+f'\n\n## ID: {ident}\n\n{body}\n'

def get_bio(text,ident):
    headings=list(HEADER.finditer(text))
    for i,m in enumerate(headings):
        if m[1]==ident:
            end=headings[i+1].start() if i+1<len(headings) else len(text)
            return text[m.end():end].strip()
    return ''

def slug(text):
    s=unicodedata.normalize('NFKD',text).encode('ascii','ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+','-',s).strip('-')[:72] or 'foto'

def git(*args):
    return subprocess.run(['git','-C',str(BASE),*args],check=True,text=True,capture_output=True).stdout.strip()

def write_atomic(path,content):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_name(path.name+'.tmp')
    tmp.write_bytes(content)
    tmp.replace(path)

def prepare(gedcom=None,bio_id=None,bio_text=None,photo=None,photo_id=None,caption='',credit='',group=False,existing=None):
    """Validate all inputs before making public-file changes."""
    previous=read_json(DATA,{})
    db=build(Path(gedcom).read_text(encoding='utf-8-sig'),previous) if gedcom else previous
    people=db.get('individuals',{})
    if not people or '0' not in people: raise ValueError('Catálogo inválido ou sem Capitão Reinaldo.')
    changes={}
    if gedcom:
        changes[DATA]=json.dumps(db,ensure_ascii=False,separators=(',',':')).encode()
    if bio_id is not None:
        if bio_id not in people: raise ValueError('Escolha uma pessoa presente no catálogo público para a biografia.')
        changes[BIO]=upsert_bio(BIO.read_text(encoding='utf-8'),bio_id,bio_text or '').encode()
    gallery=read_json(INDEX,[])
    if photo or existing:
        if photo_id not in people: raise ValueError('Escolha uma pessoa pública para vincular a foto.')
        if photo:
            from PIL import Image,ImageOps
            prefix=f'{photo_id}--{slug(people[photo_id]["name"])}'
            filename=prefix+'.webp';n=2
            while (GALLERY/filename).exists() or any(x['file']==filename for x in gallery):
                filename=f'{prefix}-{n}.webp';n+=1
            from io import BytesIO
            with Image.open(photo) as im:
                im=ImageOps.exif_transpose(im).convert('RGB')
                im.thumbnail((1600,1600))
                buf=BytesIO();im.save(buf,'WEBP',quality=85,method=5)
            changes[GALLERY/filename]=buf.getvalue()
            gallery.append(dict(file=filename,ids=[photo_id],title=people[photo_id]['name'],caption=caption.strip(),credit=credit.strip(),portrait=not group))
        else:
            item=next((x for x in gallery if x['file']==existing),None)
            if item is None or not (GALLERY/existing).is_file(): raise ValueError('Foto não encontrada.')
            item['ids']=list(dict.fromkeys(item.get('ids',[])+[photo_id]))
            if caption.strip():item['caption']=caption.strip()
            if credit.strip():item['credit']=credit.strip()
            if group:item['portrait']=False
        changes[INDEX]=json.dumps(gallery,ensure_ascii=False,indent=2).encode()
    if not changes: raise ValueError('Escolha pelo menos um GEDCOM, uma biografia ou uma foto.')
    for path,content in changes.items():write_atomic(path,content)
    return changes,db

def gui():
    import tkinter as tk
    from tkinter import ttk,filedialog,messagebox
    root=tk.Tk();root.title('Endogamia Barbalhense · Atualizar acervo');root.geometry('950x760');root.minsize(760,630)
    main=ttk.Frame(root,padding=18);main.pack(fill='both',expand=True);main.columnconfigure(1,weight=1);main.rowconfigure(6,weight=1)
    ttk.Label(main,text='Atualizar o portal',font=('TkDefaultFont',20,'bold')).grid(row=0,column=0,columnspan=3,sticky='w')
    ttk.Label(main,text='Escolha apenas o que mudou. O GEDCOM mestre permanece no seu computador.').grid(row=1,column=0,columnspan=3,sticky='w',pady=(0,12))
    ged=tk.StringVar();photo=tk.StringVar();bio_choice=tk.StringVar();photo_choice=tk.StringVar();caption=tk.StringVar();credit=tk.StringVar();existing=tk.StringVar();group=tk.BooleanVar();edit_bio=tk.BooleanVar();status=tk.StringVar(value='Carregando catálogo público…')
    current=read_json(DATA,{});choices={};prepared=set();pending_push=False
    def set_choices(db):
        nonlocal choices,current
        current=db;choices={f"{p['name']} — {p.get('birthYear') or '?'} [{id}]":id for id,p in sorted(db['individuals'].items(),key=lambda kv:kv[1]['name'].casefold())}
        for combo in (cbio,cphoto):combo['values']=list(choices)
        status.set(f"Catálogo: {len(choices)} pessoas públicas · {db.get('meta',{}).get('totalFamilies',0)} famílias")
    def show_identity_report(exc):
        dialog=tk.Toplevel(root);dialog.title('Revisar IDs FamilySearch');dialog.geometry('820x460');dialog.minsize(540,320);dialog.transient(root)
        body=ttk.Frame(dialog,padding=14);body.pack(fill='both',expand=True)
        ttk.Label(body,text=str(exc),wraplength=740,font=('TkDefaultFont',11,'bold')).pack(anchor='w')
        ttk.Label(body,text='Consulte os nomes e referências abaixo no GEDCOM mestre. Nenhum registro foi publicado.',wraplength=740).pack(anchor='w',pady=(5,10))
        list_frame=ttk.Frame(body);list_frame.pack(fill='both',expand=True)
        scrollbar=ttk.Scrollbar(list_frame);scrollbar.pack(side='right',fill='y')
        detail=tk.Text(list_frame,wrap='word',yscrollcommand=scrollbar.set);detail.pack(side='left',fill='both',expand=True);scrollbar.config(command=detail.yview)
        report=exc.report();detail.insert('1.0',report);detail.config(state='disabled')
        buttons=ttk.Frame(body);buttons.pack(fill='x',pady=(10,0))
        def copy_report():
            root.clipboard_clear();root.clipboard_append(report);copy_btn.config(text='Lista copiada')
        copy_btn=ttk.Button(buttons,text='Copiar lista',command=copy_report);copy_btn.pack(side='left')
        ttk.Button(buttons,text='Fechar',command=dialog.destroy).pack(side='right')
    def choose_ged():
        path=filedialog.askopenfilename(title='Selecionar GEDCOM mestre',filetypes=[('GEDCOM','*.ged *.gedcom'),('Todos','*')])
        if not path:return
        try:
            db=build(Path(path).read_text(encoding='utf-8-sig'),read_json(DATA,{}));ged.set(path);set_choices(db)
        except PublicIdentityError as e:show_identity_report(e)
        except Exception as e:messagebox.showerror('GEDCOM não aceito',str(e))
    def pick_photo():
        path=filedialog.askopenfilename(title='Selecionar fotografia',filetypes=[('Imagens','*.jpg *.jpeg *.png *.webp *.avif'),('Todos','*')])
        if path:photo.set(path);existing.set('')
    ttk.Label(main,text='1. GEDCOM').grid(row=2,column=0,sticky='w',pady=5);ttk.Entry(main,textvariable=ged,state='readonly').grid(row=2,column=1,sticky='ew',padx=8);ttk.Button(main,text='Escolher GEDCOM',command=choose_ged).grid(row=2,column=2,sticky='ew')
    ttk.Label(main,text='2. Biografia').grid(row=3,column=0,sticky='w',pady=(16,5));ttk.Checkbutton(main,text='Atualizar biografia selecionada',variable=edit_bio).grid(row=3,column=1,columnspan=2,sticky='w',pady=(16,5))
    cbio=ttk.Combobox(main,textvariable=bio_choice);cbio.grid(row=4,column=1,columnspan=2,sticky='ew',padx=(8,0));ttk.Label(main,text='Pessoa (nome ou ID)').grid(row=4,column=0,sticky='w')
    editor=tk.Text(main,height=8,wrap='word',undo=True);editor.grid(row=6,column=0,columnspan=3,sticky='nsew',pady=(6,10))
    def load_bio(event=None):
        ident=choices.get(bio_choice.get())
        if ident:
            editor.delete('1.0','end');editor.insert('1.0',get_bio(BIO.read_text(encoding='utf-8'),ident))
    cbio.bind('<<ComboboxSelected>>',load_bio)
    ttk.Button(main,text='Carregar texto existente',command=load_bio).grid(row=5,column=2,sticky='e')
    ttk.Label(main,text='3. Fotografia').grid(row=7,column=0,sticky='w',pady=5);ttk.Entry(main,textvariable=photo,state='readonly').grid(row=7,column=1,sticky='ew',padx=8);ttk.Button(main,text='Escolher foto',command=pick_photo).grid(row=7,column=2,sticky='ew')
    cphoto=ttk.Combobox(main,textvariable=photo_choice);cphoto.grid(row=8,column=1,columnspan=2,sticky='ew',padx=(8,0));ttk.Label(main,text='Pessoa da foto').grid(row=8,column=0,sticky='w')
    ttk.Label(main,text='Ou vincular foto existente').grid(row=9,column=0,sticky='w');cex=ttk.Combobox(main,textvariable=existing,values=['']+[x['file'] for x in read_json(INDEX,[])],state='readonly');cex.grid(row=9,column=1,columnspan=2,sticky='ew',padx=(8,0));cex.bind('<<ComboboxSelected>>',lambda e:photo.set(''))
    ttk.Label(main,text='Legenda / contexto').grid(row=10,column=0,sticky='w');ttk.Entry(main,textvariable=caption).grid(row=10,column=1,columnspan=2,sticky='ew',padx=(8,0),pady=4)
    ttk.Label(main,text='Crédito / procedência').grid(row=11,column=0,sticky='w');ttk.Entry(main,textvariable=credit).grid(row=11,column=1,sticky='ew',padx=8);ttk.Checkbutton(main,text='Foto de grupo',variable=group).grid(row=11,column=2,sticky='w')
    def filter_combo(combo,var):
        value=var.get().casefold();combo['values']=[x for x in choices if value in x.casefold()] if value else list(choices)
    for combo,var in [(cbio,bio_choice),(cphoto,photo_choice)]:combo.bind('<KeyRelease>',lambda e,c=combo,v=var:filter_combo(c,v))
    def prepare_click():
        nonlocal pending_push
        if pending_push:messagebox.showwarning('Publicação pendente','Tente publicar o commit anterior antes de preparar outra atualização.');return
        try:
            bi=choices.get(bio_choice.get()) if edit_bio.get() else None
            pi=choices.get(photo_choice.get()) if photo.get() or existing.get() else None
            if edit_bio.get() and not bi:raise ValueError('Selecione uma pessoa da lista para a biografia.')
            if (photo.get() or existing.get()) and not pi:raise ValueError('Selecione uma pessoa da lista para a foto.')
            if not messagebox.askyesno('Preparar arquivos públicos','Confirma que o texto e a fotografia podem ser publicados? O GEDCOM original ficará privado.'):return
            changes,db=prepare(ged.get() or None,bi,editor.get('1.0','end') if bi else None,photo.get() or None,pi,caption.get(),credit.get(),group.get(),existing.get() or None)
            prepared.update(changes);ged.set('');photo.set('');existing.set('');edit_bio.set(False);set_choices(db);cex['values']=['']+[x['file'] for x in read_json(INDEX,[])];status.set(f'Preparado: {len(prepared)} arquivo(s) público(s). Clique em Publicar quando estiver pronto.')
            publish_btn['state']='normal'
        except PublicIdentityError as e:show_identity_report(e)
        except Exception as e:messagebox.showerror('Não foi possível preparar',str(e))
    def publish():
        nonlocal pending_push
        try:
            if not pending_push:
                if not prepared:return
                origin=git('remote','get-url','origin').rstrip('/')
                if not re.fullmatch(r'(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)jsinatro/endogamiabarbalhense(?:\.git)?',origin,re.I):raise ValueError('Use a cópia do repositório oficial jsinatro/endogamiabarbalhense. O NTA não é mais o destino de publicação.')
                if git('branch','--show-current')!='main':raise ValueError('Use a branch main da cópia local do repositório.')
                if git('diff','--cached','--name-only'):raise ValueError('Já existem arquivos preparados no Git. Revise-os antes de publicar.')
                git('fetch','origin','main')
                if git('rev-parse','HEAD')!=git('rev-parse','origin/main'):raise ValueError('A cópia local não está sincronizada com origin/main. Sincronize-a antes de publicar; não será feito envio forçado.')
                if not messagebox.askyesno('Publicar no GitHub','Publicar somente as alterações preparadas no repositório oficial jsinatro/endogamiabarbalhense?'):return
                paths=[str(x.relative_to(BASE)) for x in prepared]
                git('add','--',*paths)
                git('commit','-m','Atualiza acervo Endogamia Barbalhense')
                pending_push=True
            subprocess.run(['git','-C',str(BASE),'push','origin','main'],check=True)
            pending_push=False;prepared.clear();publish_btn['state']='disabled';status.set('Publicação enviada. Aguarde a atualização do GitHub Pages.')
            messagebox.showinfo('Publicado','Atualização enviada ao GitHub. Aguarde alguns instantes para o site atualizar.')
        except Exception as e:messagebox.showerror('Publicação não concluída',f'{e}\n\nOs arquivos permanecem na sua cópia local. Verifique conexão/autenticação Git e tente publicar novamente.')
    buttons=ttk.Frame(main);buttons.grid(row=12,column=0,columnspan=3,sticky='ew',pady=(14,4));ttk.Button(buttons,text='Preparar atualização',command=prepare_click).pack(side='left');publish_btn=ttk.Button(buttons,text='Publicar no GitHub',command=publish,state='disabled');publish_btn.pack(side='left',padx=10)
    ttk.Label(main,textvariable=status,wraplength=880).grid(row=13,column=0,columnspan=3,sticky='w',pady=5)
    set_choices(current);root.mainloop()

if __name__=='__main__':
    gui()
