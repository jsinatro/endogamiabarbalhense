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
from gerar_catalogo import build, build_merged, PublicIdentityError, records, shared_notes, note_value, ROOT_FS, FS_ID, ATLAS_ID
from gerar_seo import changes as seo_changes
from validar_publicacao import PublicationIntegrityError
from editor_blog import open_editor
from publicacao_transacional import PublicationTransaction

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


def verify_repo():
    origins=[git('remote','get-url','--all','origin'),git('remote','get-url','--push','--all','origin')]
    official=r'(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)jsinatro/endogamiabarbalhense(?:\.git)?'
    if any(not re.fullmatch(official,origin.rstrip('/'),re.I) for origin in origins):
        raise ValueError('Use a cópia oficial jsinatro/endogamiabarbalhense.')
    if git('branch','--show-current')!='main':
        raise ValueError('Use a branch main do repositório oficial.')

def sync_repository():
    """Avança apenas a cópia limpa; nunca faz reset, stash ou push forçado."""
    verify_repo()
    if git('status','--porcelain','--untracked-files=all'):
        raise ValueError('Existem alterações locais pendentes. Revise-as antes de sincronizar. Nenhum arquivo foi descartado.')
    git('var','GIT_AUTHOR_IDENT')
    git('fetch','origin','main')
    ahead,behind=map(int,git('rev-list','--left-right','--count','HEAD...origin/main').split())
    if ahead:
        raise ValueError('Existem commits locais não sincronizados. Revise-os antes de atualizar; nenhum envio foi feito.')
    if behind:
        git('merge','--ff-only','--no-overwrite-ignore','origin/main')
    return behind

def catalog_preview(previous,db,bio_text,gallery):
    old=previous.get('individuals',{});new=db.get('individuals',{})
    added=set(new)-set(old);removed=set(old)-set(new)
    def comparable(p):
        return {k:v for k,v in p.items() if k!='gedcomId'}
    modified=sum(comparable(old[i])!=comparable(new[i]) for i in set(old)&set(new))
    def resolve(catalog,ident):
        return catalog.get('legacyIds',{}).get(ident,ident)
    references=set()
    for item in gallery:
        for ident in [*item.get('ids',[]),*item.get('portraits',{})]:
            references.add((str(ident),'Fotografia'))
    for m in HEADER.finditer(bio_text):
        if get_bio(bio_text,m[1]):
            references.add((m[1],'Biografia'))
    orphaned=sorted((ident,kind) for ident,kind in references if resolve(previous,ident) in old and resolve(db,ident) not in new)
    return {'old':len(old),'new':len(new),'added':len(added),'removed':len(removed),'modified':modified,
            'families_old':previous.get('meta',{}).get('totalFamilies',0),'families_new':db.get('meta',{}).get('totalFamilies',0),
            'orphaned':orphaned}

def missing_master_ids(previous, db, source):
    """Previously public identities absent from the private master, including its private records.

    Compare permanent IDs, never names or GEDCOM xrefs. A record still present
    but deliberately protected may leave the public projection; a missing
    identity must be reconciled with the current master before publication.
    """
    old=previous.get('individuals',{})
    removed=set(old)-set(db.get('individuals',{}))
    if not removed:
        return []
    aliases=previous.get('legacyIds',{})
    parsed=records(source)
    notes=shared_notes(parsed)
    present=set()
    for xref,tag,lines in parsed:
        if tag!='INDI':
            continue
        for i,(level,k,v) in enumerate(lines):
            if level!=1:
                continue
            if k=='REFN' and re.fullmatch(r'(?:[0-9]+(?:\.[A-Z0-9]+)*|EXT\.[0-9]+)',v):
                present.add('EB-'+v.replace('.','-'))
            elif k=='_ATLASID' and ATLAS_ID.fullmatch(v):
                present.add(v)
            elif k=='_FSFTID' and FS_ID.fullmatch(v.upper()):
                normalized=v.upper()
                present.add('0' if normalized==ROOT_FS else normalized)
                present.add(normalized)
            elif k in ('NOTE','SNOTE'):
                note=notes.get(v,'') if re.fullmatch(r'@[^@]+@',v) else note_value(lines,i)
                match=re.fullmatch(r'FamilySearch ID:\s*([A-Z0-9]+-[A-Z0-9]+)',note,re.I)
                if match:
                    fs=match.group(1).upper()
                    present.add('0' if fs==ROOT_FS else fs)
                    present.add(fs)
    represented={aliases.get(v,v) for v in present}
    missing=[]
    for ident in sorted(removed):
        p=old[ident]
        book=p.get('bookId')
        keys={ident,p.get('atlasId'),p.get('familySearchId'),'EB-'+str(book).replace('.','-') if book else None}
        if not(keys & present or ident in represented):
            missing.append(ident)
    return missing

def guard_catalog_references(previous,db,source=None):
    summary=catalog_preview(previous,db,BIO.read_text(encoding='utf-8'),read_json(INDEX,[]))
    if summary['orphaned']:
        rows='\n'.join(f'{ident} — {kind}' for ident,kind in summary['orphaned'])
        raise ValueError('A atualização retiraria pessoas que possuem fotos ou biografias publicadas. Revise os vínculos e a privacidade antes de publicar. Nenhum arquivo foi alterado.\n\n'+rows)
    if summary['removed']:
        if source is None:
            raise ValueError('A atualização retiraria registros. Revise o GEDCOM mestre atualizado no Atlas.')
        missing=missing_master_ids(previous,db,source)
        if missing:
            raise ValueError(f'Publicação bloqueada: {len(missing)} registro(s) do catálogo público não estão identificados neste GEDCOM mestre. Carregue a versão atualizada e revise as diferenças. Nenhum registro foi alterado.')
    return summary

def git_error(exc):
    return (exc.stderr or exc.stdout or str(exc)).strip() if isinstance(exc,subprocess.CalledProcessError) else str(exc)

def prepare_photo(photo, ids, title, caption="", credit="", group=False, gallery=None,
                  max_bytes=None, max_pixels=None, allowed_formats=None, gallery_dir=None):
    """Converte uma foto e monta a entrada do índice usando a regra do Atualizador."""
    path=Path(photo)
    if max_bytes is not None and (path.is_symlink() or not path.is_file()):
        raise ValueError("O arquivo precisa ser uma fotografia normal, não um atalho.")
    if max_bytes is not None and (path.stat().st_size <= 0 or path.stat().st_size > max_bytes):
        raise ValueError("A fotografia deve ter até 20 MB.")
    from io import BytesIO
    from PIL import Image, ImageOps
    if max_bytes is not None:
        with Image.open(path) as probe:
            if allowed_formats and probe.format not in allowed_formats:
                raise ValueError("O conteúdo não é uma imagem JPG, PNG ou WebP válida.")
            if max_pixels is not None and probe.width*probe.height > max_pixels:
                raise ValueError("A fotografia ultrapassa o limite de 40 megapixels.")
            probe.verify()
    gallery=gallery if gallery is not None else read_json(INDEX,[])
    gallery_dir=Path(gallery_dir) if gallery_dir is not None else GALLERY
    prefix=f'{ids[0]}--{slug(title)}'
    filename=prefix+'.webp';n=2
    while (gallery_dir/filename).exists() or any(x.get('file')==filename for x in gallery):
        filename=f'{prefix}-{n}.webp';n+=1
    with Image.open(path) as im:
        im=ImageOps.exif_transpose(im).convert('RGB')
        im.thumbnail((1600,1600))
        im.info.clear()
        buf=BytesIO();im.save(buf,'WEBP',quality=85,method=5)
    item=dict(file=filename,ids=list(ids),title=title,caption=caption.strip(),
              credit=credit.strip(),portrait=not group)
    return filename,buf.getvalue(),item


def prepare(gedcom=None,bio_id=None,bio_text=None,photo=None,photo_id=None,caption='',credit='',group=False,existing=None,blog_post=None):
    """Prepare public outputs in memory only; no worktree mutations."""
    previous=read_json(DATA,{})
    source=Path(gedcom).read_text(encoding='utf-8-sig') if gedcom else None
    db=build_merged(source,previous) if gedcom else previous
    people=db.get('individuals',{})
    if not people or '0' not in people: raise ValueError('Catálogo inválido ou sem Capitão Reinaldo.')
    changes={}
    if gedcom:
        summary=guard_catalog_references(previous,db,source)
        if summary['removed']:
            raise ValueError('Retirada de registros exige a atualização exclusiva e a confirmação da árvore pública.')
        changes[DATA]=json.dumps(db,ensure_ascii=False,separators=(',',':')).encode()
    if bio_id is not None:
        if bio_id not in people: raise ValueError('Escolha uma pessoa presente no catálogo público para a biografia.')
        changes[BIO]=upsert_bio(BIO.read_text(encoding='utf-8'),bio_id,bio_text or '').encode()
    gallery=read_json(INDEX,[])
    if photo or existing:
        if photo_id not in people: raise ValueError('Escolha uma pessoa pública para vincular a foto.')
        if photo:
            filename,photo_data,item=prepare_photo(photo,[photo_id],people[photo_id]['name'],caption,credit,group,gallery)
            changes[GALLERY/filename]=photo_data
            gallery.append(item)
        else:
            item=next((x for x in gallery if x['file']==existing),None)
            if item is None or not (GALLERY/existing).is_file(): raise ValueError('Foto não encontrada.')
            item['ids']=list(dict.fromkeys(item.get('ids',[])+[photo_id]))
            if caption.strip():item['caption']=caption.strip()
            if credit.strip():item['credit']=credit.strip()
            if group:item['portrait']=False
        changes[INDEX]=json.dumps(gallery,ensure_ascii=False,indent=2).encode()
    if blog_post:
        post=Path(blog_post)
        if post.suffix!='.md' or not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*',post.stem):
            raise ValueError('Postagem do blog: arquivo .md com nome em letras minúsculas e hífens.')
        changes[BASE/'blog/posts'/post.name]=post.read_bytes()
    if not changes: raise ValueError('Escolha pelo menos um GEDCOM, uma biografia, uma foto ou uma postagem.')
    # Gere as páginas públicas antes de gravar, usando as alterações em memória.
    overrides=None
    if blog_post:
        post=Path(blog_post)
        overrides={post.name:post.read_text(encoding='utf-8-sig')}
    seo=seo_changes(db,changes.get(BIO,BIO.read_bytes()).decode("utf-8"),gallery,BASE,post_overrides=overrides)
    changes.update(seo)
    return changes,db

def gui():
    import tkinter as tk
    from tkinter import ttk,filedialog,messagebox
    root=tk.Tk();root.title('Endogamia Barbalhense · Atualizar acervo');root.geometry('950x760');root.minsize(790,630)
    main=ttk.Frame(root,padding=18);main.pack(fill='both',expand=True);main.columnconfigure(1,weight=1);main.rowconfigure(6,weight=1)
    ttk.Label(main,text='Atualizar o portal',font=('TkDefaultFont',20,'bold')).grid(row=0,column=0,columnspan=3,sticky='w')
    ttk.Label(main,text='Escolha apenas o que mudou. O GEDCOM mestre permanece no seu computador.').grid(row=1,column=0,columnspan=3,sticky='w',pady=(0,12))
    ged=tk.StringVar();photo=tk.StringVar();bio_choice=tk.StringVar();photo_choice=tk.StringVar();caption=tk.StringVar();credit=tk.StringVar();existing=tk.StringVar();group=tk.BooleanVar();edit_bio=tk.BooleanVar();status=tk.StringVar(value='Carregando catálogo público…')
    current=read_json(DATA,{});choices={};tx=PublicationTransaction(BASE)
    def set_choices(db):
        nonlocal choices,current
        current=db;choices={f"{p['name']} — {p.get('birthYear') or '?'} [{id}]":id for id,p in sorted(db['individuals'].items(),key=lambda kv:kv[1]['name'].casefold())}
        for combo in (cbio,cphoto):combo['values']=list(choices)
        status.set(f"Catálogo: {len(choices)} pessoas públicas · {db.get('meta',{}).get('totalFamilies',0)} famílias")
    def show_identity_report(exc):
        integrity=isinstance(exc,PublicationIntegrityError)
        title='Revisar integridade genealógica' if integrity else 'Revisar identificadores permanentes'
        dialog=tk.Toplevel(root);dialog.title(title);dialog.geometry('820x460');dialog.minsize(540,320);dialog.transient(root)
        body=ttk.Frame(dialog,padding=14);body.pack(fill='both',expand=True)
        ttk.Label(body,text=str(exc),wraplength=740,font=('TkDefaultFont',11,'bold')).pack(anchor='w')
        instruction=('Revise os registros no GEDCOM mestre com o Crivo/Atlas, usando evidência documental. Nenhum registro foi publicado. A lista é privada: não envie ao repositório.' if integrity else 'Abra o GEDCOM mestre no Atlas Publicador para atribuir IDs permanentes. Nenhum registro foi publicado.')
        ttk.Label(body,text=instruction,wraplength=740).pack(anchor='w',pady=(5,10))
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
        if tx.draft():messagebox.showwarning('Publicação pendente','Conclua ou descarte a revisão preparada.');return
        path=filedialog.askopenfilename(title='Selecionar GEDCOM mestre',filetypes=[('GEDCOM','*.ged *.gedcom'),('Todos','*')])
        if not path:return
        try:
            db=build_merged(Path(path).read_text(encoding='utf-8-sig'),read_json(DATA,{}));ged.set(path);set_choices(db)
        except (PublicIdentityError,PublicationIntegrityError) as e:show_identity_report(e)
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
    def refresh_pending(review=None):
        candidate=tx.draft()
        publish_btn['state']='normal' if candidate else 'disabled'
        discard_btn['state']='normal' if candidate else 'disabled'
        if candidate:
            review=review or tx.review(candidate)
            status.set(f"Revisão local preparada: {len(review['paths'])} arquivo(s). Nenhuma publicação automática. Revise e confirme.")
        else:
            set_choices(read_json(DATA,{}))
            cex['values']=['']+[x['file'] for x in read_json(INDEX,[])]

    def ensure_ready():
        if tx.draft():
            messagebox.showwarning('Publicação pendente','Conclua ou descarte a revisão preparada antes de iniciar outra.')
            return False
        status.set('Sincronizando com o GitHub…');root.update_idletasks()
        if sync_repository():
            status.set('Nova versão sincronizada. Reinicie o Atualizador.')
            messagebox.showinfo('Nova versão','Feche e abra o Atualizador novamente para carregar os geradores atualizados.')
            return False
        return True

    def prepare_click():
        try:
            if not ensure_ready():return
            base_head=tx.head()
            bi=choices.get(bio_choice.get()) if edit_bio.get() else None
            pi=choices.get(photo_choice.get()) if photo.get() or existing.get() else None
            if edit_bio.get() and not bi:raise ValueError('Selecione uma pessoa da lista para a biografia.')
            if (photo.get() or existing.get()) and not pi:raise ValueError('Selecione uma pessoa da lista para a foto.')
            if not messagebox.askyesno('Preparar arquivos públicos','Confirma que o texto e a fotografia podem ser publicados? O GEDCOM original ficará privado.'):return
            changes,db=prepare(ged.get() or None,bi,editor.get('1.0','end') if bi else None,photo.get() or None,pi,caption.get(),credit.get(),group.get(),existing.get() or None)
            review=tx.stage(changes,base_head)
            if not review:
                status.set('Nenhuma alteração a preparar.');return
            ged.set('');photo.set('');existing.set('');edit_bio.set(False)
            refresh_pending(review)
        except (PublicIdentityError,PublicationIntegrityError) as e:show_identity_report(e)
        except Exception as e:messagebox.showerror('Não foi possível preparar',git_error(e))

    def confirm_review(review):
        dialog=tk.Toplevel(root);dialog.title('Revisar publicação');dialog.geometry('790x550');dialog.minsize(540,360);dialog.transient(root)
        body=ttk.Frame(dialog,padding=14);body.pack(fill='both',expand=True)
        ttk.Label(body,text=f"Pessoas públicas: {review['old_people']} → {review['new_people']} · famílias: {review['old_families']} → {review['new_families']}",font=('TkDefaultFont',12,'bold')).pack(anchor='w')
        ttk.Label(body,text=f"Novos registros: {review['new_records']} · alterados: {review['changed_records']} · retirados: {review['withdrawn']} · aliases: {review['old_aliases']} → {review['new_aliases']}",wraplength=740).pack(anchor='w',pady=2)
        ttk.Label(body,text=f"Arquivos: {review['added']} novos, {review['modified']} alterados, {review['deleted']} páginas retiradas.\nRevisão: {review['base'][:12]} → {review['candidate'][:12]}",wraplength=740).pack(anchor='w',pady=6)
        ttk.Label(body,text='Revise os arquivos e confirme que nomes, relatos, vínculos e fotografias estão autorizados. O GEDCOM mestre não será enviado.',wraplength=740).pack(anchor='w',pady=6)
        frame=ttk.Frame(body);frame.pack(fill='both',expand=True)
        scroll=ttk.Scrollbar(frame);scroll.pack(side='right',fill='y')
        detail=tk.Text(frame,wrap='word',yscrollcommand=scroll.set);detail.pack(side='left',fill='both',expand=True);scroll.config(command=detail.yview)
        labels={'A':'Novo','M':'Alterado','D':'Retirada'}
        detail.insert('1.0','\n'.join(f"{labels[action]} — {path}" for path,action in sorted(review['paths'].items())))
        detail.config(state='disabled')
        result=[False]
        def approve():
            result[0]=True;dialog.destroy()
        buttons=ttk.Frame(body);buttons.pack(fill='x',pady=(10,0))
        ttk.Button(buttons,text='Cancelar',command=dialog.destroy).pack(side='right')
        ttk.Button(buttons,text='Confirmar publicação no GitHub',command=approve).pack(side='right',padx=8)
        dialog.grab_set();root.wait_window(dialog)
        return result[0]

    def publish():
        try:
            verify_repo()
            candidate=tx.draft()
            if not candidate:return
            review=tx.review(candidate)
            if not confirm_review(review):return
            if review['withdrawn'] and not messagebox.askyesno('Confirmar retirada de fichas',f"Confirma a retirada intencional de {review['withdrawn']} ficha(s) públicas? O GEDCOM mestre não será alterado."):return
            if review['deleted'] and not messagebox.askyesno('Confirmar retirada de páginas',f"Confirma a retirada de {review['deleted']} página(s) SEO derivadas? Fotos, biografias e o mestre não serão excluídos."):return
            tx.publish(candidate,confirmed=True,withdrawal_confirmed=bool(review['withdrawn']),deletion_confirmed=bool(review['deleted']))
            refresh_pending()
            status.set('Publicação confirmada no GitHub. Aguarde a atualização do GitHub Pages.')
            messagebox.showinfo('Publicado','A revisão foi confirmada no GitHub e a cópia local está sincronizada.')
        except Exception as e:
            status.set('Publicação não concluída ou sincronização pendente. A revisão local está preservada.')
            messagebox.showerror('Revisar publicação',f'{git_error(e)}\n\nO rascunho não é descartado em caso de falha. Antes de reenviar, o atualizador verificará a revisão remota.')
    def discard_draft():
        try:
            candidate=tx.draft()
            if not candidate:return
            if not messagebox.askyesno('Descartar revisão local','Descartar apenas o rascunho preparado? Isso não desfaz uma eventual publicação já realizada no GitHub.'):return
            tx.discard(candidate);refresh_pending()
        except Exception as e:messagebox.showerror('Rascunho preservado',git_error(e))

    def quick_gedcom():
        if tx.draft():
            messagebox.showwarning('Atualização pendente','Conclua a publicação pendente antes de iniciar outro GEDCOM.');return
        if ged.get() or photo.get() or existing.get() or edit_bio.get():
            messagebox.showwarning('Edição em andamento','Finalize a edição atual antes de usar a atualização direta de GEDCOM.');return
        path=filedialog.askopenfilename(title='Selecionar GEDCOM mestre privado',filetypes=[('GEDCOM','*.ged *.gedcom'),('Todos','*')])
        if not path:return
        try:
            if not ensure_ready():return
            base_head=tx.head()
            previous=read_json(DATA,{})
            set_choices(previous)
            cex['values']=['']+[x['file'] for x in read_json(INDEX,[])]
            status.set('Validando GEDCOM localmente…');root.update_idletasks()
            source=Path(path).read_text(encoding='utf-8-sig')
            db=build_merged(source,previous)
            summary=guard_catalog_references(previous,db,source)
            if previous.get('individuals')==db.get('individuals') and previous.get('legacyIds',{})==db.get('legacyIds',{}) and summary['families_old']==summary['families_new']:
                status.set('GEDCOM já sincronizado. Nenhuma mudança no catálogo público.')
                messagebox.showinfo('Nada a publicar','O catálogo público já corresponde ao GEDCOM selecionado.');return
            preview=(f"Pessoas públicas: {summary['old']} → {summary['new']}\n"
                     f"Famílias: {summary['families_old']} → {summary['families_new']}\n\n"
                     f"Novas pessoas: {summary['added']}\n"
                     f"Registros alterados: {summary['modified']}\n"
                     f"Removidas do recorte: {summary['removed']}\n\n"
                     "Serão preparados o catálogo público e as páginas SEO derivadas dele. GEDCOM mestre, fotos e biografias não serão modificados.\n\nPreparar para revisão?")
            if summary['removed'] and not messagebox.askyesno('Confirmar retirada do catálogo',f"Confirma a retirada intencional de {summary['removed']} ficha(s) pública(s), ainda identificadas no GEDCOM mestre?"):
                set_choices(previous);return
            if not messagebox.askyesno('Revisar e preparar GEDCOM',preview):
                set_choices(previous);return
            if git('status','--porcelain','--untracked-files=all') or git('rev-parse','HEAD')!=base_head:
                raise ValueError('A cópia local mudou durante a revisão. Nenhum catálogo foi gravado; tente novamente.')
            seo=seo_changes(db,BIO.read_text(encoding="utf-8"),read_json(INDEX,[]),BASE)
            changes={**seo,DATA:json.dumps(db,ensure_ascii=False,separators=(',',':')).encode()}
            review=tx.stage(changes,base_head,allow_withdrawal=bool(summary['removed']))
            if review:refresh_pending(review)
            else:status.set('Nenhuma alteração a preparar.')
        except (PublicIdentityError,PublicationIntegrityError) as e:
            status.set('GEDCOM não publicado: revise as pendências.');show_identity_report(e)
        except Exception as e:
            status.set('GEDCOM não publicado. Revise o aviso.')
            messagebox.showerror('Atualização não concluída',git_error(e))
    def open_blog():
        if tx.draft() or ged.get() or photo.get() or existing.get() or edit_bio.get():
            messagebox.showwarning('Atualização em andamento','Conclua a atualização atual antes de editar o blog.');return
        try:
            if not ensure_ready():return
            base_head=tx.head()
            def accept(changes,url):
                if any(content is None for content in changes.values()):
                    raise ValueError('A edição do blog não pode excluir fichas.')
                review=tx.stage(changes,base_head)
                if review:refresh_pending(review)
            open_editor(root,BASE,accept)
        except Exception as e:messagebox.showerror('Editor do blog',git_error(e))
    buttons=ttk.Frame(main);buttons.grid(row=12,column=0,columnspan=3,sticky='ew',pady=(14,4))
    ttk.Button(buttons,text='Atualizar GEDCOM direto',command=quick_gedcom).grid(row=0,column=0,padx=(0,8),pady=2,sticky='w')
    ttk.Button(buttons,text='Preparar atualização',command=prepare_click).grid(row=0,column=1,padx=4,pady=2,sticky='w')
    ttk.Button(buttons,text='Blog / Postagens',command=open_blog).grid(row=0,column=2,padx=4,pady=2,sticky='w')
    publish_btn=ttk.Button(buttons,text='Publicar no GitHub',command=publish,state='disabled');publish_btn.grid(row=1,column=0,padx=(0,8),pady=2,sticky='w')
    discard_btn=ttk.Button(buttons,text='Descartar revisão',command=discard_draft,state='disabled');discard_btn.grid(row=1,column=1,padx=4,pady=2,sticky='w')
    ttk.Label(main,textvariable=status,wraplength=740).grid(row=13,column=0,columnspan=3,sticky='w',pady=5)
    set_choices(current)
    try:refresh_pending()
    except Exception as e:messagebox.showerror('Revisar rascunho local',git_error(e))
    root.mainloop()


def cli(argv):
    """Um comando só. Sem argumentos abre a janela; com argumentos atualiza direto.

    python3 atualizar.py ~/mestre.ged
    python3 atualizar.py ~/mestre.ged --biografia ID texto.md
    python3 atualizar.py --foto-perfil ID foto.jpg --legenda "..." --credito "..."
    python3 atualizar.py --foto-galeria ID foto.jpg --legenda "..." --credito "..."
    python3 atualizar.py --blog minha-postagem.md
    Acrescente --publicar para enviar ao GitHub no mesmo comando.
    """
    import argparse
    ap=argparse.ArgumentParser(description='Atualiza o Endogamia Barbalhense num comando só. O GEDCOM mestre fica no seu computador; vivos não entram no site.')
    ap.add_argument('gedcom',nargs='?',help='GEDCOM mestre privado (pessoa e relacionamentos)')
    ap.add_argument('--biografia',nargs=2,metavar=('ID','ARQUIVO'),help='biografia da pessoa, texto em arquivo')
    ap.add_argument('--foto-perfil',nargs=2,metavar=('ID','ARQUIVO'),help='foto de perfil da pessoa')
    ap.add_argument('--foto-galeria',nargs=2,metavar=('ID','ARQUIVO'),help='foto da galeria ligada à pessoa')
    ap.add_argument('--legenda',default='')
    ap.add_argument('--credito',default='')
    ap.add_argument('--publicar',action='store_true',help='commit e envio ao GitHub ao final')
    ap.add_argument('--blog',metavar='ARQUIVO',help='postagem do blog em Markdown (blog/posts/)')
    args=ap.parse_args(argv)
    if args.foto_perfil and args.foto_galeria:
        ap.error('Use --foto-perfil ou --foto-galeria, um de cada vez.')
    photo=args.foto_perfil or args.foto_galeria
    try:
        changes,db=prepare(
            gedcom=args.gedcom,
            bio_id=args.biografia[0] if args.biografia else None,
            bio_text=Path(args.biografia[1]).read_text(encoding='utf-8') if args.biografia else None,
            photo=photo[1] if photo else None,
            photo_id=photo[0] if photo else None,
            caption=args.legenda,credit=args.credito,
            group=bool(args.foto_galeria),
            blog_post=args.blog)
    except (PublicIdentityError,PublicationIntegrityError) as exc:
        raise SystemExit(f'{exc}\n{exc.report()}')
    except Exception as exc:
        raise SystemExit(f'Não atualizei nada: {git_error(exc)}')
    for path,content in changes.items():
        if content is None:
            Path(path).unlink(missing_ok=True)
        else:
            Path(path).parent.mkdir(parents=True,exist_ok=True)
            tmp=Path(str(path)+'.tmp');tmp.write_bytes(content);tmp.replace(path)
    meta=db.get('meta',{})
    print(f"Atualizado: {meta.get('totalIndividuals')} pessoas, {meta.get('totalFamilies')} famílias, {len(changes)} arquivo(s).")
    if args.publicar:
        git('add','-A')
        if git('status','--porcelain'):
            git('commit','-m','Atualiza o acervo pelo atualizador')
            git('push','origin','HEAD')
            print('Publicado no GitHub. Aguarde cerca de 1 minuto e recarregue o site.')
        else:
            print('Nada novo para publicar.')

if __name__=='__main__':
    import sys
    if len(sys.argv)>1:
        cli(sys.argv[1:])
    else:
        gui()
