/*
 * ImageForm -- crop and display size of an image region.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Crop is in source pixels and real: OK cuts the box out of the picture
 * (`Raster.cutOut`).  The display size is the region's rectangle in points.
 */
"use strict";

export class ImageForm extends Form {

    static edit(region, onChanged) {
        const dlg = new ImageForm();
        dlg.region = region;
        dlg.onChanged = onChanged;
        dlg.Text = Locale.Text("Image settings");
        dlg.Modal = true;
        dlg.fill(region);
        dlg.Show();
        dlg.CropX.SetFocus();
        return dlg;
    }

    fill(region) {
        let size = { width: region.pixelWidth || 0,
                     height: region.pixelHeight || 0 };
        if (!size.width || !size.height) {
            try {
                size = Raster.pixelSize(region);
            } catch (error) {
                size = { width: 0, height: 0 };
            }
        }
        const crop = region.crop || { x: 0, y: 0,
                                      width: size.width, height: size.height };
        this.Natural.Text = Locale.Text("Picture: {0} × {1} px",
                                        size.width, size.height);
        this.CropX.Text = String(crop.x || 0);
        this.CropY.Text = String(crop.y || 0);
        this.CropW.Text = String(crop.width || size.width || 0);
        this.CropH.Text = String(crop.height || size.height || 0);
        this.ImgWidth.Text = String(Math.round(region.width || size.width || 0));
        this.ImgHeight.Text = String(Math.round(region.height || size.height || 0));
        this.Keep.Active = true;
        this.AltText.Text = region.alt || "";
    }

    BtnOk_Click() {
        if (!this.region)
            return;
        let size = { width: this.region.pixelWidth || 0,
                     height: this.region.pixelHeight || 0 };
        if (!size.width || !size.height) {
            try {
                size = Raster.pixelSize(this.region);
            } catch (error) {
                size = { width: 0, height: 0 };
            }
        }
        const x = Math.max(0, Math.floor(Number(this.CropX.Text) || 0));
        const y = Math.max(0, Math.floor(Number(this.CropY.Text) || 0));
        let width = Math.floor(Number(this.CropW.Text) || 0);
        let height = Math.floor(Number(this.CropH.Text) || 0);
        if (!(width > 0)) width = size.width || 1;
        if (!(height > 0)) height = size.height || 1;
        /* a crop is real: the pixels outside the box leave the file */
        Raster.cutOut(this.region, { x: x, y: y, width: width, height: height });

        let shownWidth = Number(this.ImgWidth.Text) || this.region.width || 100;
        let shownHeight = Number(this.ImgHeight.Text) || this.region.height || 100;
        if (this.Keep.Active && width > 0)
            shownHeight = shownWidth * height / width;
        this.region.width = Math.max(20, shownWidth);
        this.region.height = Math.max(20, shownHeight);
        this.region.alt = this.AltText.Text || "";
        if (this.onChanged)
            this.onChanged();
        this.Close();
    }

    BtnCancel_Click() {
        this.Close();
    }
}
