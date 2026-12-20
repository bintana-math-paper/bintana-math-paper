/*
 * ImageForm -- crop and display size of an image region.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Crop is in source pixels and real: OK cuts the box out of the picture
 * (`Raster.cutOut`).  The display size is the region's rectangle in points.
 * Each change of the crop is shown on the sheet (`onPreview`, the box in
 * source pixels; null when the dialog closes) so the person sees what stays.
 */
"use strict";

export class ImageForm extends Form {

    static edit(region, onChanged, onPreview) {
        const dlg = new ImageForm();
        dlg.region = region;
        dlg.onChanged = onChanged;
        dlg.onPreview = onPreview;
        dlg.Text = Locale.Text("Image settings");
        dlg.Modal = true;
        dlg.fill(region);
        dlg.On("Close", () => {
            if (dlg.onPreview)
                dlg.onPreview(null);
        });
        dlg.Show();
        dlg.CropX.SetFocus();
        dlg.preview();
        return dlg;
    }

    sourceSize(region) {
        let size = { width: region.pixelWidth || 0,
                     height: region.pixelHeight || 0 };
        if (!size.width || !size.height) {
            try {
                size = Raster.pixelSize(region);
            } catch (error) {
                size = { width: 0, height: 0 };
            }
        }
        return size;
    }

    fill(region) {
        this.syncing = true;
        const size = this.sourceSize(region);
        this.size = size;
        const crop = region.crop || { x: 0, y: 0,
                                      width: size.width, height: size.height };
        this.Natural.Text = Locale.Text("Picture: {0} × {1} px",
                                        size.width, size.height);
        const width = Math.max(1, size.width), height = Math.max(1, size.height);
        this.CropX.Min = 0;
        this.CropX.Max = width - 1;
        this.CropY.Min = 0;
        this.CropY.Max = height - 1;
        this.CropX.Value = Math.min(width - 1, crop.x || 0);
        this.CropY.Value = Math.min(height - 1, crop.y || 0);
        this.CropW.Min = 1;
        this.CropH.Min = 1;
        this.limitCrop();
        this.CropW.Value = crop.width || width;
        this.CropH.Value = crop.height || height;
        this.ImgWidth.Min = 20;
        this.ImgWidth.Max = 5000;
        this.ImgHeight.Min = 20;
        this.ImgHeight.Max = 5000;
        this.ImgWidth.Value = Math.round(region.width || size.width || 20);
        this.ImgHeight.Value = Math.round(region.height || size.height || 20);
        this.Keep.Active = true;
        this.AltText.Text = region.alt || "";
        this.syncing = false;
    }

    /* The box cannot leave the picture: what is left of it from X and Y. */
    limitCrop() {
        const size = this.size;
        this.CropW.Max = Math.max(1, size.width - this.CropX.Value);
        this.CropH.Max = Math.max(1, size.height - this.CropY.Value);
    }

    cropBox() {
        const size = this.size;
        const x = Math.max(0, Math.floor(Number(this.CropX.Value) || 0));
        const y = Math.max(0, Math.floor(Number(this.CropY.Value) || 0));
        let width = Math.floor(Number(this.CropW.Value) || 0);
        let height = Math.floor(Number(this.CropH.Value) || 0);
        if (!(width > 0)) width = size.width || 1;
        if (!(height > 0)) height = size.height || 1;
        return { x: x, y: y, width: width, height: height };
    }

    preview() {
        if (!this.syncing && this.onPreview)
            this.onPreview(this.cropBox());
    }

    cropChanged() {
        if (this.syncing)
            return;
        this.limitCrop();
        const box = this.cropBox();
        /* with Keep proportions the shown height follows the crop's */
        if (this.Keep.Active && box.width > 0) {
            this.syncing = true;
            this.ImgHeight.Value = Math.max(20, Math.round(
                this.ImgWidth.Value * box.height / box.width));
            this.syncing = false;
        }
        this.preview();
    }

    CropX_Change() { this.cropChanged(); }
    CropY_Change() { this.cropChanged(); }
    CropW_Change() { this.cropChanged(); }
    CropH_Change() { this.cropChanged(); }

    ImgWidth_Change() {
        if (this.syncing || !this.Keep.Active)
            return;
        const box = this.cropBox();
        this.syncing = true;
        this.ImgHeight.Value = Math.max(20, Math.round(
            this.ImgWidth.Value * box.height / box.width));
        this.syncing = false;
    }

    ImgHeight_Change() {
        if (this.syncing || !this.Keep.Active)
            return;
        const box = this.cropBox();
        this.syncing = true;
        this.ImgWidth.Value = Math.max(20, Math.round(
            this.ImgHeight.Value * box.width / box.height));
        this.syncing = false;
    }

    BtnOk_Click() {
        if (!this.region)
            return;
        const box = this.cropBox();
        /* a crop is real: the pixels outside the box leave the file */
        Raster.cutOut(this.region, box);
        this.region.width = Math.max(20, Number(this.ImgWidth.Value) || this.region.width || 100);
        this.region.height = Math.max(20, Number(this.ImgHeight.Value) || this.region.height || 100);
        this.region.alt = this.AltText.Text || "";
        if (this.onChanged)
            this.onChanged();
        this.Close();
    }

    BtnCancel_Click() {
        this.Close();
    }
}
