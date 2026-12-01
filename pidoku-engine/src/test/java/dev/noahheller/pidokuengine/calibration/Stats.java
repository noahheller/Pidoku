package dev.noahheller.pidokuengine.calibration;

import java.util.Arrays;
import java.util.Comparator;
import java.util.stream.IntStream;

/** The small amount of statistics the analysis needs, so it runs on the engine alone. */
final class Stats {

    private Stats() {
    }

    /**
     * Weighted ridge regression. Features are standardised before the penalty so it treats them
     * alike, and the intercept isn't penalised.
     *
     * @return {intercept, b1..bk} in the features' own units; a feature that doesn't vary gets 0
     */
    static double[] ridge(double[][] x, double[] y, double[] w, double lambda) {
        int n = y.length;
        int k = n == 0 ? 0 : x[0].length;
        double wSum = 0;
        double yMean = 0;
        for (int i = 0; i < n; i++) {
            wSum += w[i];
            yMean += w[i] * y[i];
        }
        yMean /= wSum;

        double[] mean = new double[k];
        double[] sd = new double[k];
        for (int j = 0; j < k; j++) {
            for (int i = 0; i < n; i++) mean[j] += w[i] * x[i][j];
            mean[j] /= wSum;
            for (int i = 0; i < n; i++) sd[j] += w[i] * (x[i][j] - mean[j]) * (x[i][j] - mean[j]);
            sd[j] = Math.sqrt(sd[j] / wSum);
        }
        int[] used = IntStream.range(0, k).filter(j -> sd[j] > 1e-12).toArray();
        int m = used.length;

        double[][] a = new double[m][m];
        double[] b = new double[m];
        for (int i = 0; i < n; i++) {
            double[] z = new double[m];
            for (int p = 0; p < m; p++) z[p] = (x[i][used[p]] - mean[used[p]]) / sd[used[p]];
            double r = y[i] - yMean;
            for (int p = 0; p < m; p++) {
                b[p] += w[i] * z[p] * r;
                for (int q = 0; q < m; q++) a[p][q] += w[i] * z[p] * z[q];
            }
        }
        for (int p = 0; p < m; p++) a[p][p] += lambda;
        double[] beta = solve(a, b);

        double[] coef = new double[k + 1];
        coef[0] = yMean;
        for (int p = 0; p < m; p++) {
            int j = used[p];
            coef[j + 1] = beta[p] / sd[j];
            coef[0] -= coef[j + 1] * mean[j];
        }
        return coef;
    }

    static double predict(double[] coef, double[] x) {
        double y = coef[0];
        for (int j = 0; j < x.length; j++) y += coef[j + 1] * x[j];
        return y;
    }

    /** Gaussian elimination with partial pivoting; a is symmetric positive definite here. */
    static double[] solve(double[][] a, double[] b) {
        int n = b.length;
        double[][] m = new double[n][];
        for (int i = 0; i < n; i++) {
            m[i] = Arrays.copyOf(a[i], n + 1);
            m[i][n] = b[i];
        }
        for (int col = 0; col < n; col++) {
            int pivot = col;
            for (int r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
            double[] t = m[col];
            m[col] = m[pivot];
            m[pivot] = t;
            for (int r = col + 1; r < n; r++) {
                double f = m[r][col] / m[col][col];
                for (int c = col; c <= n; c++) m[r][c] -= f * m[col][c];
            }
        }
        double[] x = new double[n];
        for (int r = n - 1; r >= 0; r--) {
            double s = m[r][n];
            for (int c = r + 1; c < n; c++) s -= m[r][c] * x[c];
            x[r] = s / m[r][r];
        }
        return x;
    }

    /** Spearman rank correlation (ties get their mean rank). */
    static double spearman(double[] a, double[] b) {
        return pearson(ranks(a), ranks(b));
    }

    static double pearson(double[] a, double[] b) {
        int n = a.length;
        if (n < 2) return Double.NaN;
        double ma = Arrays.stream(a).average().orElse(0);
        double mb = Arrays.stream(b).average().orElse(0);
        double sab = 0, saa = 0, sbb = 0;
        for (int i = 0; i < n; i++) {
            sab += (a[i] - ma) * (b[i] - mb);
            saa += (a[i] - ma) * (a[i] - ma);
            sbb += (b[i] - mb) * (b[i] - mb);
        }
        return saa == 0 || sbb == 0 ? Double.NaN : sab / Math.sqrt(saa * sbb);
    }

    static double[] ranks(double[] values) {
        Integer[] order = IntStream.range(0, values.length).boxed().toArray(Integer[]::new);
        Arrays.sort(order, Comparator.comparingDouble(i -> values[i]));
        double[] ranks = new double[values.length];
        int i = 0;
        while (i < order.length) {
            int j = i;
            while (j + 1 < order.length && values[order[j + 1]] == values[order[i]]) j++;
            double rank = (i + j) / 2.0 + 1;
            for (int t = i; t <= j; t++) ranks[order[t]] = rank;
            i = j + 1;
        }
        return ranks;
    }

    /** The q-quantile (0..1) by linear interpolation; NaN when empty. */
    static double quantile(double[] values, double q) {
        if (values.length == 0) return Double.NaN;
        double[] sorted = values.clone();
        Arrays.sort(sorted);
        double pos = q * (sorted.length - 1);
        int lo = (int) Math.floor(pos);
        int hi = (int) Math.ceil(pos);
        return sorted[lo] + (pos - lo) * (sorted[hi] - sorted[lo]);
    }

    static double median(double[] values) {
        return quantile(values, 0.5);
    }
}
