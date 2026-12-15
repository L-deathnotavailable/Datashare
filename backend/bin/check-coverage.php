<?php

declare(strict_types=1);

$report = simplexml_load_file($argv[1] ?? 'coverage/clover.xml');
if ($report === false || !isset($report->project->metrics)) {
    fwrite(STDERR, "Rapport Clover absent ou invalide.\n");
    exit(1);
}
$metrics = $report->project->metrics;
$total = (int) $metrics['statements'];
$covered = (int) $metrics['coveredstatements'];
$percentage = $total > 0 ? 100 * $covered / $total : 0;
printf("Couverture des lignes : %.2f %% (%d/%d), seuil : 70 %%.\n", $percentage, $covered, $total);
exit($total > 0 && $percentage >= 70 ? 0 : 1);
