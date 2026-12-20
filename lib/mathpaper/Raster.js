/*
 * Raster -- a picture stored as base64 in an `image` region.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The document keeps only the base64 text, the source pixel size, the crop in
 * source pixels and the display rectangle.  The decoded `Bitmap` and its crop
 * are a runtime cache: they never enter `regionData` or the saved JSON.
 */
"use strict";

export class Raster {

    static base64(region) {
        let data = typeof region.data === "string" ? region.data : "";
        data = data.split("\n").join("").split("\r").join("")
                   .split(" ").join("").split("\t").join("");
        return data;
    }

    static mime(region) {
        const data = Raster.base64(region);
        if (data.indexOf("iVBORw0KGgo") === 0) return "image/png";
        if (data.indexOf("/9j/") === 0) return "image/jpeg";
        if (data.indexOf("UklGR") === 0) return "image/webp";
        if (data.indexOf("Qk") === 0) return "image/bmp";
        if (data.indexOf("SUkq") === 0 || data.indexOf("TU0A") === 0)
            return "image/tiff";
        return "image/png";
    }

    static baseBitmap(region) {
        const data = Raster.base64(region);
        if (!data)
            return null;
        if (region._rasterBase && region._rasterBaseKey === data)
            return region._rasterBase;
        const bitmap = Bitmap.FromBytes(Bytes.FromBase64(data));
        region._rasterBaseKey = data;
        region._rasterBase = bitmap;
        return bitmap;
    }

    static pixelSize(region) {
        const width = Math.floor(Number(region.pixelWidth));
        const height = Math.floor(Number(region.pixelHeight));
        if (width > 0 && height > 0)
            return { width: width, height: height };
        const bitmap = Raster.baseBitmap(region);
        return bitmap ? { width: bitmap.Width, height: bitmap.Height }
                      : { width: 0, height: 0 };
    }

    static cropValue(value, size) {
        const source = value && typeof value === "object" ? value : {};
        let x = Math.floor(Number(source.x));
        let y = Math.floor(Number(source.y));
        let width = Math.floor(Number(source.width));
        let height = Math.floor(Number(source.height));
        if (!(x >= 0)) x = 0;
        if (!(y >= 0)) y = 0;
        if (!(width > 0)) width = size.width;
        if (!(height > 0)) height = size.height;
        if (size.width > 0)
            x = Math.max(0, Math.min(size.width - 1, x));
        if (size.height > 0)
            y = Math.max(0, Math.min(size.height - 1, y));
        width = Math.max(1, size.width > 0
                            ? Math.min(size.width - x, width) : width);
        height = Math.max(1, size.height > 0
                             ? Math.min(size.height - y, height) : height);
        return { x: x, y: y, width: width, height: height };
    }

    static crop(region) {
        return Raster.cropValue(region.crop, Raster.pixelSize(region));
    }

    static bitmap(region) {
        const base = Raster.baseBitmap(region);
        if (!base)
            return null;
        const crop = Raster.crop(region);
        const key = Raster.base64(region) + "|" + crop.x + "," + crop.y + "," +
                    crop.width + "," + crop.height;
        if (region._raster && region._rasterKey === key)
            return region._raster;
        let bitmap = base;
        if (crop.x !== 0 || crop.y !== 0 ||
            crop.width !== base.Width || crop.height !== base.Height)
            bitmap = base.Crop(crop.x, crop.y, crop.width, crop.height);
        region._rasterKey = key;
        region._raster = bitmap;
        return bitmap;
    }

    /* A real crop: the box (source pixels of the picture as stored) is cut
     * out and the region keeps only those pixels, as PNG, so what was
     * cropped away is gone from the file.  Answers whether anything
     * changed. */
    static cutOut(region, box) {
        const base = Raster.baseBitmap(region);
        if (!base)
            return false;
        const crop = Raster.cropValue(box, { width: base.Width,
                                             height: base.Height });
        if (crop.x === 0 && crop.y === 0 &&
            crop.width === base.Width && crop.height === base.Height) {
            delete region.crop;
            return false;
        }
        const piece = base.Crop(crop.x, crop.y, crop.width, crop.height);
        region.data = piece.ToPng().ToBase64();
        region.pixelWidth = piece.Width;
        region.pixelHeight = piece.Height;
        delete region.crop;
        region._rasterBase = null;
        region._rasterBaseKey = "";
        region._raster = null;
        region._rasterKey = "";
        return true;
    }

    static height(region, width) {
        const crop = Raster.crop(region);
        if (!crop.width || !width)
            return 24;
        return Math.max(24, width * crop.height / crop.width);
    }

    static draw(p, region, x, y, width, height) {
        const bitmap = Raster.bitmap(region);
        if (!bitmap)
            return;
        p.Image(bitmap, x, y, width, height);
    }
}
