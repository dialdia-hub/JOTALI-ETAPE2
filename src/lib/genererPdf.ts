import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateFr, normaliserCouleurPdf } from './format';
import type { Client, Document, Entreprise } from './types';

interface GenererPdfOptions {
  document: Document;
  entreprise: Entreprise | null;
  client: Client | null;
  mentionJotali?: boolean;
  afficherCachet?: boolean;
}

interface ImageChargee {
  dataUrl: string;
  width: number;
  height: number;
}

function nettoyerTextePdf(texte: string): string {
  return texte
    .replace(/\u202f|\u00a0/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...');
}

function formatFcfaPdf(montant: number | string | null | undefined): string {
  const n = Math.round(Number(montant ?? 0));
  const formate = new Intl.NumberFormat('fr-FR').format(n);
  return `${nettoyerTextePdf(formate)} FCFA`;
}

function hexVersRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [15, 23, 42];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function teinteSurBlanc(rgb: [number, number, number], alpha: number): [number, number, number] {
  return [
    Math.round(255 * (1 - alpha) + rgb[0] * alpha),
    Math.round(255 * (1 - alpha) + rgb[1] * alpha),
    Math.round(255 * (1 - alpha) + rgb[2] * alpha),
  ];
}

function chargerImageDataUrl(url: string): Promise<ImageChargee | null> {
  return new Promise((resolve) => {
    let resolu = false;
    const finir = (valeur: ImageChargee | null) => {
      if (resolu) return;
      resolu = true;
      window.clearTimeout(timer);
      resolve(valeur);
    };

    const timer = window.setTimeout(() => finir(null), 5000);

    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          if (!w || !h) {
            finir(null);
            return;
          }
          const canvas = window.document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            finir(null);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/png');
          finir({ dataUrl, width: w, height: h });
        } catch {
          finir(null);
        }
      };
      img.onerror = () => finir(null);
      img.src = url;
    } catch {
      finir(null);
    }
  });
}

function dimensionsContenues(
  srcW: number,
  srcH: number,
  maxW: number,
  maxH: number,
): { w: number; h: number } {
  const ratio = Math.min(maxW / srcW, maxH / srcH);
  return { w: srcW * ratio, h: srcH * ratio };
}

function nomFichierPdf(doc: Document): string {
  const nettoyer = (valeur: string) =>
    valeur
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
  const type = nettoyer(doc.type_document || 'Document');
  const numero = doc.numero_document ? nettoyer(doc.numero_document) : '';
  return `${numero ? `${type}-${numero}` : type || 'document'}.pdf`;
}

export async function genererPdfBlob({
  document: doc,
  entreprise: ent,
  client,
  mentionJotali = false,
  afficherCachet = false,
}: GenererPdfOptions): Promise<{ blob: Blob; filename: string; pdf: jsPDF }> {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = pdf.internal.pageSize.getWidth(); // 210
  const pageH = pdf.internal.pageSize.getHeight(); // 297
  const margeX = 16;
  const largeurUtile = pageW - margeX * 2; // 178

  const couleurHex = normaliserCouleurPdf(ent?.couleur_pdf);
  const rgb = hexVersRgb(couleurHex);
  const teinte8 = teinteSurBlanc(rgb, 0.08);
  const teinte3 = teinteSurBlanc(rgb, 0.03);
  const teinteBord = teinteSurBlanc(rgb, 0.2);

  const grisTexte: [number, number, number] = [100, 116, 139];
  const anthracite: [number, number, number] = [30, 41, 59];
  const vertPaye: [number, number, number] = [6, 95, 70];
  const ambre: [number, number, number] = [217, 119, 6];

  const modele = doc.modele_pdf;
  const estBandeau = modele === 'Classique' || modele === 'Luxe';
  const estMinimaliste = modele === 'Minimaliste';

  const [logoImg, cachetImg] = await Promise.all([
    ent?.logo_url ? chargerImageDataUrl(ent.logo_url) : Promise.resolve(null),
    afficherCachet && ent?.cachet_url ? chargerImageDataUrl(ent.cachet_url) : Promise.resolve(null),
  ]);

  const nomEntreprise = nettoyerTextePdf(ent?.nom_entreprise || 'Votre entreprise');
  const slogan = ent?.slogan_activite ? nettoyerTextePdf(ent.slogan_activite) : '';
  const infosEnt = [
    ent?.adresse ? nettoyerTextePdf(ent.adresse) : '',
    ent?.telephone_whatsapp ? `Tél : ${nettoyerTextePdf(ent.telephone_whatsapp)}` : '',
    ent?.ninea_rc ? `NINEA/RC : ${nettoyerTextePdf(ent.ninea_rc)}` : '',
  ]
    .filter(Boolean)
    .join('  ·  ');
  const typeDocUpper = nettoyerTextePdf(doc.type_document.toUpperCase());
  const numDoc = nettoyerTextePdf(doc.numero_document || 'Brouillon');

  let y = 16;

  // --- EN-TETE ---
  if (estBandeau) {
    const hauteurBandeau = infosEnt ? 42 : 34;
    pdf.setFillColor(...rgb);
    pdf.rect(0, 0, pageW, hauteurBandeau, 'F');
    if (modele === 'Luxe') {
      pdf.setFillColor(255, 255, 255);
      pdf.setDrawColor(...teinteSurBlanc(rgb, 0.72));
      pdf.setLineWidth(1.2);
      pdf.line(0, hauteurBandeau, pageW, hauteurBandeau);
    }

    let texteX = margeX;
    if (logoImg) {
      const boxSize = 18;
      pdf.setFillColor(255, 255, 255);
      pdf.roundedRect(margeX, 9, boxSize, boxSize, 2, 2, 'F');
      const dim = dimensionsContenues(logoImg.width, logoImg.height, boxSize - 2, boxSize - 2);
      pdf.addImage(
        logoImg.dataUrl,
        'PNG',
        margeX + (boxSize - dim.w) / 2,
        9 + (boxSize - dim.h) / 2,
        dim.w,
        dim.h,
      );
      texteX = margeX + boxSize + 4;
    }

    const maxNomW = pageW - margeX - texteX - 52;
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(15);
    const lignesNom = pdf.splitTextToSize(nomEntreprise, maxNomW);
    pdf.text(lignesNom.slice(0, 2), texteX, 16);

    if (slogan) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(235, 240, 245);
      pdf.text(pdf.splitTextToSize(slogan, maxNomW).slice(0, 1), texteX, 16 + lignesNom.slice(0, 2).length * 5.2);
    }

    // Type + Numero a droite
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(16);
    pdf.text(typeDocUpper, pageW - margeX, 16, { align: 'right' });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(235, 240, 245);
    pdf.text(numDoc, pageW - margeX, 22, { align: 'right' });

    if (infosEnt) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.8);
      pdf.setTextColor(225, 232, 240);
      const lignesInfos = pdf.splitTextToSize(infosEnt, largeurUtile);
      pdf.text(lignesInfos.slice(0, 2), margeX, hauteurBandeau - 6);
    }

    y = hauteurBandeau + 10;
  } else {
    if (estMinimaliste) {
      pdf.setFillColor(...rgb);
      pdf.rect(0, 0, pageW, 3, 'F');
    }

    let texteX = margeX;
    if (logoImg) {
      const box = 16;
      const dim = dimensionsContenues(logoImg.width, logoImg.height, box, box);
      pdf.addImage(
        logoImg.dataUrl,
        'PNG',
        margeX,
        y + (box - dim.h) / 2,
        dim.w,
        dim.h,
      );
      texteX = margeX + dim.w + 4;
    }

    const maxNomW = pageW - margeX - texteX - 50;
    pdf.setTextColor(...rgb);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(estMinimaliste ? 13 : 15);
    const lignesNom = pdf.splitTextToSize(nomEntreprise, maxNomW);
    pdf.text(lignesNom.slice(0, 2), texteX, y + 6);

    let yInfoEnt = y + 6 + lignesNom.slice(0, 2).length * 5;
    if (slogan) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(...grisTexte);
      pdf.text(pdf.splitTextToSize(slogan, maxNomW).slice(0, 1), texteX, yInfoEnt);
      yInfoEnt += 4;
    }
    if (infosEnt && !estMinimaliste) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.6);
      pdf.setTextColor(...grisTexte);
      const lignesInfos = pdf.splitTextToSize(infosEnt, maxNomW + 10);
      pdf.text(lignesInfos.slice(0, 2), texteX, yInfoEnt);
      yInfoEnt += lignesInfos.slice(0, 2).length * 3.5;
    }

    pdf.setTextColor(...rgb);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(estMinimaliste ? 12 : 16);
    pdf.text(typeDocUpper, pageW - margeX, y + 6, { align: 'right' });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(...grisTexte);
    pdf.text(numDoc, pageW - margeX, y + 11.5, { align: 'right' });

    const ligneY = Math.max(yInfoEnt + 3, y + 20);
    pdf.setDrawColor(...rgb);
    pdf.setLineWidth(estMinimaliste ? 0.5 : 0.8);
    pdf.line(margeX, ligneY, pageW - margeX, ligneY);

    if (estMinimaliste && infosEnt) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(...grisTexte);
      pdf.text(pdf.splitTextToSize(infosEnt, largeurUtile).slice(0, 1), margeX, ligneY + 4.5);
      y = ligneY + 11;
    } else {
      y = ligneY + 8;
    }
  }

  // --- BLOC CLIENT + DATES ---
  const clientBoxW = 90;
  const lignesClient: string[] = [
    nettoyerTextePdf(client?.nom_client || '-'),
    ...(client?.adresse_ville ? pdf.splitTextToSize(nettoyerTextePdf(client.adresse_ville), clientBoxW - 10) : []),
    ...(client?.tel_whatsapp ? [`+${nettoyerTextePdf(client.tel_whatsapp)}`] : []),
  ];
  const clientBoxH = Math.max(20, 11 + lignesClient.length * 4.5);

  pdf.setFillColor(...teinte8);
  pdf.roundedRect(margeX, y, clientBoxW, clientBoxH, 2, 2, 'F');
  pdf.setFillColor(...rgb);
  pdf.rect(margeX, y, 1.4, clientBoxH, 'F');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(...rgb);
  pdf.text('CLIENT', margeX + 5, y + 5.5);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(...anthracite);
  pdf.text(lignesClient[0], margeX + 5, y + 10.5);

  if (lignesClient.length > 1) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(...grisTexte);
    pdf.text(lignesClient.slice(1), margeX + 5, y + 15);
  }

  // Dates à droite
  let yDate = y + 6;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.8);
  pdf.setTextColor(...grisTexte);
  pdf.text(
    nettoyerTextePdf(`Émis le ${formatDateFr(doc.date_emission)}`),
    pageW - margeX,
    yDate,
    { align: 'right' },
  );
  yDate += 5;

  if (doc.date_echeance) {
    pdf.text(
      nettoyerTextePdf(`Échéance : ${formatDateFr(doc.date_echeance)}`),
      pageW - margeX,
      yDate,
      { align: 'right' },
    );
    yDate += 5;
  }

  if (doc.type_document === 'Recu' && doc.statut === 'Paye') {
    const badgeW = 28;
    pdf.setFillColor(...vertPaye);
    pdf.roundedRect(pageW - margeX - badgeW, yDate - 1, badgeW, 6, 3, 3, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.8);
    pdf.setTextColor(255, 255, 255);
    pdf.text('SOLDÉ / PAYÉ', pageW - margeX - badgeW / 2, yDate + 3.1, { align: 'center' });
  }

  y += clientBoxH + 8;

  // --- TABLEAU DES LIGNES (jspdf-autotable) ---
  const lignes = (doc.lignes_items || []).map((l) => {
    const qte = Number(l.quantite || 0);
    const pu = Number(l.prix_unitaire || 0);
    return [
      nettoyerTextePdf(l.designation || '-'),
      nettoyerTextePdf(String(qte)),
      formatFcfaPdf(pu),
      formatFcfaPdf(qte * pu),
    ];
  });

  autoTable(pdf, {
    startY: y,
    margin: { left: margeX, right: margeX, bottom: 26 },
    head: [['Désignation', 'Qté', 'Prix unitaire', 'Total']],
    body: lignes.length > 0 ? lignes : [['-', '0', formatFcfaPdf(0), formatFcfaPdf(0)]],
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: 8.8,
      textColor: anthracite,
      cellPadding: { top: 3, right: 3, bottom: 3, left: 3 },
      lineColor: [226, 232, 240],
      lineWidth: { bottom: 0.2 },
      valign: 'middle',
    },
    headStyles: {
      fillColor: estMinimaliste ? teinte8 : rgb,
      textColor: estMinimaliste ? rgb : [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      cellPadding: { top: 3.2, right: 3, bottom: 3.2, left: 3 },
      lineColor: estMinimaliste ? rgb : [255, 255, 255],
      lineWidth: estMinimaliste ? { bottom: 0.6 } : 0,
    },
    alternateRowStyles: estMinimaliste ? undefined : { fillColor: teinte3 },
    columnStyles: {
      0: { cellWidth: 'auto', halign: 'left' },
      1: { cellWidth: 16, halign: 'right' },
      2: { cellWidth: 36, halign: 'right' },
      3: { cellWidth: 38, halign: 'right', fontStyle: 'bold' },
    },
  });

  const dernierY = (pdf as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20;
  y = dernierY + 8;

  // --- RECAPITULATIF ---
  const aTva = Number(doc.montant_tva) > 0;
  const afficherPaiements =
    doc.type_document !== 'Devis' &&
    doc.type_document !== 'Recu' &&
    Number(doc.montant_paye) > 0;

  const hauteurTotaux = 16 + (aTva ? 6 : 0) + (afficherPaiements ? 13 : 0);
  if (y + hauteurTotaux > pageH - 42) {
    pdf.addPage();
    y = 20;
  }

  const boxTotauxW = 78;
  const xTotaux = pageW - margeX - boxTotauxW;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.8);
  pdf.setTextColor(...grisTexte);
  pdf.text('Sous-total HT', xTotaux + 2, y);
  pdf.text(formatFcfaPdf(doc.sous_total_ht), pageW - margeX - 2, y, { align: 'right' });
  y += 5.5;

  if (aTva) {
    pdf.text('TVA 18 %', xTotaux + 2, y);
    pdf.text(formatFcfaPdf(doc.montant_tva), pageW - margeX - 2, y, { align: 'right' });
    y += 5.5;
  }

  // Total / Montant encaissé
  pdf.setFillColor(...rgb);
  pdf.roundedRect(xTotaux, y - 3.5, boxTotauxW, 10, 1.8, 1.8, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(255, 255, 255);
  pdf.text(doc.type_document === 'Recu' ? 'Montant encaissé' : 'Total', xTotaux + 3.5, y + 2.8);
  pdf.text(formatFcfaPdf(doc.montant_total), pageW - margeX - 3.5, y + 2.8, { align: 'right' });
  y += 12;

  if (afficherPaiements) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.8);
    pdf.setTextColor(...grisTexte);
    pdf.text('Déjà payé', xTotaux + 2, y);
    pdf.setTextColor(...vertPaye);
    pdf.text(formatFcfaPdf(doc.montant_paye), pageW - margeX - 2, y, { align: 'right' });
    y += 5.5;

    const reste = Math.max(Math.round(Number(doc.reste_a_payer || 0)), 0);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(...(reste > 0 ? ambre : vertPaye));
    pdf.text('Reste à payer', xTotaux + 2, y);
    pdf.text(formatFcfaPdf(reste), pageW - margeX - 2, y, { align: 'right' });
    y += 7;
  }

  // --- NOTES CLIENT ---
  if (doc.notes_client) {
    const titreNotes =
      doc.type_document === 'Recu' && doc.document_origine_id
        ? 'DÉTAILS DU RÈGLEMENT'
        : 'NOTES';
    const lignesNotes = pdf.splitTextToSize(nettoyerTextePdf(doc.notes_client), largeurUtile - 10);
    const hNotes = 11 + lignesNotes.length * 4.2;
    if (y + hNotes > pageH - 42) {
      pdf.addPage();
      y = 20;
    }
    pdf.setFillColor(...teinte8);
    pdf.roundedRect(margeX, y, largeurUtile, hNotes, 2, 2, 'F');
    pdf.setFillColor(...rgb);
    pdf.rect(margeX, y, 1.4, hNotes, 'F');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(...rgb);
    pdf.text(titreNotes, margeX + 5, y + 5.5);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.3);
    pdf.setTextColor(...anthracite);
    pdf.text(lignesNotes, margeX + 5, y + 10.5);
    y += hNotes + 6;
  }

  // --- CACHET & SIGNATURE (Business uniquement) ---
  if (cachetImg) {
    const dim = dimensionsContenues(cachetImg.width, cachetImg.height, 44, 22);
    const hBlocCachet = dim.h + 10;
    if (y + hBlocCachet > pageH - 40) {
      pdf.addPage();
      y = 20;
    }
    const cx = pageW - margeX - dim.w;
    pdf.addImage(cachetImg.dataUrl, 'PNG', cx, y, dim.w, dim.h);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.8);
    pdf.setTextColor(...grisTexte);
    pdf.text('CACHET & SIGNATURE', cx + dim.w / 2, y + dim.h + 4, { align: 'center' });
    y += hBlocCachet;
  }

  // --- INFOS DE PAIEMENT WAVE / OM / VIREMENT ---
  if (ent?.infos_paiement_client) {
    const lignesPaiement = pdf.splitTextToSize(
      nettoyerTextePdf(ent.infos_paiement_client),
      largeurUtile - 10,
    );
    const hPaiement = 11 + lignesPaiement.length * 4.2;
    if (y + hPaiement > pageH - 28) {
      pdf.addPage();
      y = 20;
    }
    pdf.setFillColor(...teinte8);
    pdf.roundedRect(margeX, y, largeurUtile, hPaiement, 2, 2, 'F');
    pdf.setFillColor(...rgb);
    pdf.rect(margeX, y, 1.4, hPaiement, 'F');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(...rgb);
    pdf.text('PAIEMENT (WAVE / ORANGE MONEY / VIREMENT)', margeX + 5, y + 5.5);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.3);
    pdf.setTextColor(...anthracite);
    pdf.text(lignesPaiement, margeX + 5, y + 10.5);
  }

  // --- PIED DE PAGE ---
  const nbPages = pdf.getNumberOfPages();
  const piedTexte = nettoyerTextePdf(ent?.pied_de_page || 'Merci pour votre confiance.');
  for (let p = 1; p <= nbPages; p++) {
    pdf.setPage(p);
    const yLigne = mentionJotali ? pageH - 20 : pageH - 15;
    pdf.setDrawColor(...teinteBord);
    pdf.setLineWidth(0.3);
    pdf.line(margeX, yLigne, pageW - margeX, yLigne);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(...grisTexte);
    pdf.text(pdf.splitTextToSize(piedTexte, largeurUtile).slice(0, 1), pageW / 2, yLigne + 5, {
      align: 'center',
    });

    if (mentionJotali) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.2);
      pdf.setTextColor(...rgb);
      pdf.text('Créé avec JOTALI', pageW / 2, yLigne + 10.5, { align: 'center' });
    }

    if (nbPages > 1) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7);
      pdf.setTextColor(...grisTexte);
      pdf.text(`${p} / ${nbPages}`, pageW - margeX, pageH - 5, { align: 'right' });
    }
  }

  const filename = nomFichierPdf(doc);
  const blob = pdf.output('blob');
  return { blob, filename, pdf };
}

export async function genererEtTelechargerPdf(options: GenererPdfOptions): Promise<void> {
  const { pdf, filename } = await genererPdfBlob(options);
  pdf.save(filename);
}
