FROM alpine:3.24
RUN apk add --no-cache bash~5 coreutils~9 gawk~5 findutils~4
COPY --chmod=755 sweep.sh /sweep.sh
CMD ["/sweep.sh"]
