/**
 * An SVG path through [[x, y], …], smooth but honest: it passes through every
 * point and never swings past them, so it can't show a high or low that isn't
 * in the data (monotone cubic interpolation).
 */
export const smoothPath = (points) => {
    const last = points.length - 1;
    if (last < 0) return '';
    const p = (v) => v.toFixed(2);
    const slope = points.slice(1).map(([x, y], i) => (y - points[i][1]) / ((x - points[i][0]) || 1));
    const tangent = points.map((_, i) => {
        if (i === 0) return slope[0] || 0;
        if (i === last) return slope[last - 1];
        const [a, b] = [slope[i - 1], slope[i]];
        return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    });
    return points.slice(1).reduce((path, [x, y], i) => {
        const [px, py] = points[i];
        const h = (x - px) / 3;
        return `${path}C${p(px + h)} ${p(py + tangent[i] * h)} ${p(x - h)} ${p(y - tangent[i + 1] * h)} ${p(x)} ${p(y)}`;
    }, `M${p(points[0][0])} ${p(points[0][1])}`);
};
