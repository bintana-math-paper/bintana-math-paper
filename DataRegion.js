/*
 * DataRegion -- a CSV table, its summary and a scatter or histogram of the
 * chosen columns.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

class DataRegion extends Component {

    Load(data) {
        this.data = null;
        Input.Text = data.source || "";
        XColumn.Text = data.xcolumn || "";
        YColumn.Text = data.ycolumn || "";
        ChartMode.Items = [Locale.Text("Scatter"), Locale.Text("Histogram"),
                           Locale.Text("Box"), Locale.Text("Residuals")];
        ChartMode.Index = data.chart === "histogram" ? 1
                        : data.chart === "box" ? 2
                        : data.chart === "residuals" ? 3 : 0;
        Model.Items = [Locale.Text("Polynomial"), Locale.Text("Exponential"),
                       Locale.Text("Power"), Locale.Text("Logistic")];
        Model.Index = data.model === "exponential" ? 1
                    : data.model === "power" ? 2
                    : data.model === "logistic" ? 3 : 0;
        FitDegree.Value = data.degree === undefined ? 1 : data.degree;
        Bins.Value = data.bins === undefined ? 0 : data.bins;
        BandMode.Items = [Locale.Text("None"), Locale.Text("Confidence"),
                          Locale.Text("Prediction"), Locale.Text("Both")];
        BandMode.Index = data.band === "prediction" ? 2
                       : data.band === "both" ? 3
                       : (data.band === "confidence" || data.band === true)
                         ? 1 : 0;
        Palette.Items = [Locale.Text("Default"), Locale.Text("Warm"),
                         Locale.Text("Cool"), Locale.Text("Mono")];
        Palette.Index = data.palette === "warm" ? 1
                      : data.palette === "cool" ? 2
                      : data.palette === "mono" ? 3 : 0;
        this.updateChartControls();
        this.data = data;
        this.update();
    }

    update() {
        if (!this.data)
            return;
        this.data.source = Input.Text;
        this.data.xcolumn = XColumn.Text;
        this.data.ycolumn = YColumn.Text;
        this.data.chart = ChartMode.Index === 1 ? "histogram"
                        : ChartMode.Index === 2 ? "box"
                        : ChartMode.Index === 3 ? "residuals" : "scatter";
        this.data.degree = Math.floor(FitDegree.Value);
        this.data.model = Model.Index === 1 ? "exponential"
                        : Model.Index === 2 ? "power"
                        : Model.Index === 3 ? "logistic" : "polynomial";
        this.data.bins = Math.floor(Bins.Value);
        this.data.palette = Palette.Index === 1 ? "warm"
                          : Palette.Index === 2 ? "cool"
                          : Palette.Index === 3 ? "mono" : "default";
        this.data.band = BandMode.Index === 1 ? "confidence"
                       : BandMode.Index === 2 ? "prediction"
                       : BandMode.Index === 3 ? "both" : "none";
        Summary.Text = Data.summary(Input.Text, XColumn.Text, YColumn.Text,
                                    this.data.degree, this.data.model);
        Chart.Redraw();
    }

    Present(data) {
        Summary.Text = Data.summary(data.source || "", data.xcolumn || "",
                                    data.ycolumn || "", data.degree,
                                    data.model);
        Chart.Redraw();
    }

    Chart_Draw(p, width, height) {
        if (!this.data)
            return;
        if (this.data.chart === "histogram")
            Data.drawHistogram(p, width, height, this.data.source || "",
                               this.data.xcolumn || "", this.data.bins);
        else if (this.data.chart === "box")
            Data.drawBox(p, width, height, this.data.source || "",
                         this.data.ycolumn || this.data.xcolumn || "");
        else if (this.data.chart === "residuals")
            Data.drawResiduals(p, width, height, this.data.source || "",
                               this.data.xcolumn || "",
                               this.data.ycolumn || "", this.data.degree);
        else
            Data.draw(p, width, height, this.data.source || "",
                      this.data.xcolumn || "", this.data.ycolumn || "",
                      this.data.degree, this.data.palette, this.data.band,
                      this.data.model);
    }

    SetFocusHere() {
        Input.SetFocus();
    }

    Input_Change() {
        if (!this.data)
            return;
        this.update();
        if (this.onChange)
            this.onChange();
    }

    XColumn_Change() {
        if (!this.data)
            return;
        this.updateChartControls();
        this.update();
        if (this.onChange)
            this.onChange();
    }

    YColumn_Change() {
        if (!this.data)
            return;
        this.updateChartControls();
        this.update();
        if (this.onChange)
            this.onChange();
    }

    ChartMode_Select() {
        if (!this.data)
            return;
        this.updateChartControls();
        this.update();
        if (this.onChange)
            this.onChange();
    }

    Model_Select() {
        if (!this.data)
            return;
        this.updateChartControls();
        this.update();
        if (this.onChange)
            this.onChange();
    }

    FitDegree_Change() {
        if (!this.data)
            return;
        this.update();
        if (this.onChange)
            this.onChange();
    }

    Bins_Change() {
        if (!this.data)
            return;
        this.update();
        if (this.onChange)
            this.onChange();
    }

    Palette_Select() {
        if (!this.data)
            return;
        this.update();
        if (this.onChange)
            this.onChange();
    }

    BandMode_Select() {
        if (!this.data)
            return;
        this.update();
        if (this.onChange)
            this.onChange();
    }

    updateChartControls() {
        const histogram = ChartMode.Index === 1;
        const scatter = ChartMode.Index === 0;
        const residuals = ChartMode.Index === 3;
        const multiple = (XColumn.Text || "").indexOf(",") >= 0 ||
                         (YColumn.Text || "").indexOf(",") >= 0;
        ModelLabel.Visible = scatter && !multiple;
        Model.Visible = scatter && !multiple;
        FitLabel.Visible = (scatter || residuals) && !multiple &&
                           Model.Index === 0;
        FitDegree.Visible = (scatter || residuals) && !multiple &&
                            Model.Index === 0;
        BinsLabel.Visible = histogram;
        Bins.Visible = histogram;
        PaletteLabel.Visible = scatter;
        Palette.Visible = scatter;
        BandMode.Visible = scatter && !multiple;
    }

    Pick_Click() {
        if (this.onPick)
            this.onPick(this, Pick.Active);
    }

    BtnImport_Click() {
        Dialog.OpenFile("Import a CSV table",
                        { Filters: [["CSV tables", "*.csv *.txt"],
                                    ["Every file", "*"]] },
                        (path) => {
            try {
                const text = File.Load(path);
                Input.Text = text;
                XColumn.Text = "";
                YColumn.Text = "";
                this.update();
                if (this.onChange)
                    this.onChange();
            } catch (error) {
                Message.Error("Could not read {0}: {1}", path, error.message);
            }
        });
    }

    BtnExport_Click() {
        Dialog.SaveFile("Export the table as CSV",
                        { Name: "data.csv",
                          Filters: [["CSV tables", "*.csv"]] },
                        (path) => {
            try {
                File.Save(path, Data.csv(Input.Text));
            } catch (error) {
                Message.Error("Could not write {0}: {1}", path, error.message);
            }
        });
    }

    /* A column is numeric only when every filled cell is a number; otherwise
     * it stays text, which is what keeps a postal code or an ID with a leading
     * zero from being turned into 1234. */
    BtnXlsx_Click() {
        Dialog.SaveFile("Export the table as Excel",
                        { Name: "data.xlsx",
                          Filters: [["Excel workbooks", "*.xlsx"]] },
                        (path) => {
            try {
                Xlsx.Write(path, [Data.xlsxSheet(Input.Text)]);
            } catch (error) {
                Message.Error("Could not write {0}: {1}", path, error.message);
            }
        });
    }

    BtnCopyRegion_Click() {
        if (this.onCopyRegion)
            this.onCopyRegion(this);
    }

    BtnDuplicate_Click() {
        if (this.onDuplicate)
            this.onDuplicate(this);
    }

    BtnRemove_Click() {
        if (this.onRemove)
            this.onRemove(this);
    }
}
