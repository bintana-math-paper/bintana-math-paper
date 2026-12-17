/*
 * Document properties: the sheet itself rather than a region.
 *
 * Page size and orientation, the four margins, the optional header and
 * footer (with {title}, {page} and {pages}), the first page that shows each,
 * the start of page numbering and its first number, squared paper and the
 * watermark.
 * The title itself is a text region on the sheet, styled `title`, and is not
 * edited here.  OK writes the properties into the document; Cancel leaves it
 * untouched.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class DocumentForm extends Form {

    static edit(document, onAccept) {
        const dlg = new DocumentForm();

        dlg.document = document;
        dlg.onAccept = onAccept;
        dlg.closed = false;
        dlg.syncing = true;
        dlg.Text = Locale.Text("Document properties");
        dlg.Modal = true;

        const page = Document.pageOf(document);
        const margins = Document.marginsOf(document);
        dlg.originalPage = page;
        dlg.originalMargins = margins;
        const header = Document.pageTextOf(document, "header");
        const footer = Document.pageTextOf(document, "footer");
        const grid = Document.gridOf(document);
        const watermark = Document.watermarkOf(document);
        dlg.PageSize.Index = ["a4", "letter", "legal", "a5", "a3", "custom"]
                             .indexOf(page.size);
        if (dlg.PageSize.Index < 0)
            dlg.PageSize.Index = 5;
        dlg.Orientation.Index = page.orientation === "landscape" ? 1 : 0;
        dlg.PageWidth.Value = Document.millimetersFromPoints(page.width);
        dlg.PageHeight.Value = Document.millimetersFromPoints(page.height);

        dlg.MarginTop.Value = Document.millimetersFromPoints(margins.top);
        dlg.MarginRight.Value = Document.millimetersFromPoints(margins.right);
        dlg.MarginBottom.Value = Document.millimetersFromPoints(margins.bottom);
        dlg.MarginLeft.Value = Document.millimetersFromPoints(margins.left);

        dlg.HeaderOn.Active = header.enabled;
        dlg.HeaderAlign.Index = ["left", "center", "right"]
                                .indexOf(header.align);
        if (dlg.HeaderAlign.Index < 0)
            dlg.HeaderAlign.Index = 2;
        dlg.HeaderText.Text = header.text;
        dlg.FooterOn.Active = footer.enabled;
        dlg.FooterAlign.Index = ["left", "center", "right"]
                                .indexOf(footer.align);
        if (dlg.FooterAlign.Index < 0)
            dlg.FooterAlign.Index = 1;
        dlg.FooterText.Text = footer.text;
        dlg.HeaderFromPage.Value = Document.headerFromPageOf(document);
        dlg.FooterFromPage.Value = Document.footerFromPageOf(document);
        dlg.PageNumberFrom.Value = Document.pageNumberFromOf(document);
        dlg.PageNumberStart.Value = Document.pageNumberStartOf(document);

        dlg.GridOn.Active = grid.show;
        dlg.MarginGuides.Active = Document.marginGuidesOf(document);
        dlg.GridSize.Value = grid.size;
        dlg.WatermarkOn.Active = watermark.enabled;
        dlg.WatermarkText.Text = watermark.text;
        dlg.WatermarkAngle.Value = watermark.angle;
        dlg.WatermarkOpacity.Value = Math.round(watermark.opacity * 100);
        dlg.WatermarkSize.Value = watermark.size;
        dlg.WatermarkRepeat.Active = watermark.repeat;
        dlg.WatermarkGap.Value = watermark.gap;
        dlg.WatermarkGap.Enabled = watermark.repeat;
        dlg.Author.Text = document.author || "";
        dlg.Subject.Text = document.subject || "";
        dlg.Keywords.Text = document.keywords || "";

        dlg.syncing = false;
        dlg.Show();
        return dlg;
    }

    preset() {
        const sizes = ["a4", "letter", "legal", "a5", "a3"];
        const at = PageSize.Index;
        if (at < 0 || at >= sizes.length)
            return null;
        return Document.pageSize(sizes[at]);
    }

    /* the gap only means something when the mark is repeated */
    WatermarkRepeat_Click() {
        WatermarkGap.Enabled = WatermarkRepeat.Active === true;
    }

    PageSize_Select() {
        if (this.syncing)
            return;
        const base = this.preset();
        if (!base)
            return;
        const landscape = Orientation.Index === 1;
        this.syncing = true;
        PageWidth.Value = Document.millimetersFromPoints(
            landscape ? base.height : base.width);
        PageHeight.Value = Document.millimetersFromPoints(
            landscape ? base.width : base.height);
        this.syncing = false;
    }

    Orientation_Select() {
        if (this.syncing)
            return;
        this.syncing = true;
        const width = PageWidth.Value;
        const height = PageHeight.Value;
        PageWidth.Value = height;
        PageHeight.Value = width;
        this.syncing = false;
    }

    PageWidth_Change() {
        if (!this.syncing && PageSize.Index < 5) {
            this.syncing = true;
            PageSize.Index = 5;
            this.syncing = false;
        }
    }

    PageHeight_Change() { this.PageWidth_Change(); }

    BtnOk_Click() {
        if (!this.document) {
            this.Close();
            return;
        }
        const sizes = ["a4", "letter", "legal", "a5", "a3", "custom"];
        this.document.page = {
            size: sizes[PageSize.Index || 0] || "custom",
            orientation: Orientation.Index === 1 ? "landscape" : "portrait",
            width: Document.pointsFromMillimeters(PageWidth.Value),
            height: Document.pointsFromMillimeters(PageHeight.Value)
        };
        this.document.margins = {
            top: Document.pointsFromMillimeters(MarginTop.Value),
            right: Document.pointsFromMillimeters(MarginRight.Value),
            bottom: Document.pointsFromMillimeters(MarginBottom.Value),
            left: Document.pointsFromMillimeters(MarginLeft.Value)
        };
        this.document.header = {
            enabled: HeaderOn.Active === true,
            text: HeaderText.Text,
            align: ["left", "center", "right"][HeaderAlign.Index || 0] || "right"
        };
        this.document.footer = {
            enabled: FooterOn.Active === true,
            text: FooterText.Text,
            align: ["left", "center", "right"][FooterAlign.Index || 0] || "center"
        };
        this.document.headerFromPage =
            Document.headerFromPageValue(HeaderFromPage.Value);
        this.document.footerFromPage =
            Document.footerFromPageValue(FooterFromPage.Value);
        this.document.pageNumberFrom =
            Document.pageNumberFromValue(PageNumberFrom.Value);
        this.document.pageNumberStart =
            Document.pageNumberStartValue(PageNumberStart.Value);
        this.document.grid = {
            show: GridOn.Active === true,
            size: Math.round(GridSize.Value * 10) / 10
        };
        this.document.watermark = {
            enabled: WatermarkOn.Active === true,
            text: String(WatermarkText.Text || ""),
            angle: WatermarkAngle.Value,
            opacity: WatermarkOpacity.Value / 100,
            size: WatermarkSize.Value,
            repeat: WatermarkRepeat.Active === true,
            gap: WatermarkGap.Value
        };
        this.document.marginGuides = MarginGuides.Active === true;
        this.document.author = String(Author.Text || "").trim();
        this.document.subject = String(Subject.Text || "").trim();
        this.document.keywords = String(Keywords.Text || "").trim();
        const old = this.originalPage || {};
        const oldMargins = this.originalMargins || {};
        const newPage = this.document.page;
        const newMargins = this.document.margins;
        if (old.width !== newPage.width || old.height !== newPage.height ||
            oldMargins.left !== newMargins.left ||
            oldMargins.right !== newMargins.right ||
            oldMargins.top !== newMargins.top ||
            oldMargins.bottom !== newMargins.bottom)
            Document.fitToPage(this.document);
        if (this.onAccept)
            this.onAccept();
        this.Close();
    }

    BtnCancel_Click() {
        this.Close();
    }
}
